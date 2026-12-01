#include <windows.h>
#include <winsqlite/winsqlite3.h>
#include <stdio.h>
#include <string.h>
#include "store.h"

static sqlite3 *db;
/* The form and server validation use the same campus vocabulary. */
static const char options[] =
    "{\"categories\":[\"backpack\",\"calculator\",\"charger\",\"earbuds\",\"keys\",\"laptop\",\"notebook\",\"phone\",\"skateboard\",\"umbrella\",\"wallet\",\"water bottle\"],"
    "\"colors\":[\"black\",\"blue\",\"brown\",\"green\",\"grey\",\"orange\",\"pink\",\"purple\",\"red\",\"silver\",\"white\",\"yellow\",\"multicolor\"],"
    "\"locations\":[\"Cafeteria\",\"Computer Lab\",\"Gym\",\"Lecture Hall\",\"Library\",\"Main Gate\"],"
    "\"desks\":[\"Computer Lab help desk\",\"Gym reception\",\"Library circulation desk\",\"Main Gate security desk\",\"Student Services desk\"]}";

const char *store_options(void) { return options; }

int store_open(const char *path) {
    if (sqlite3_open(path, &db) != SQLITE_OK) return 0;
    sqlite3_busy_timeout(db, 3000);
    return sqlite3_exec(db,
        "CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, receipt TEXT UNIQUE NOT NULL,"
        "title TEXT NOT NULL, category TEXT NOT NULL, color TEXT NOT NULL, location TEXT NOT NULL,"
        "found_date TEXT NOT NULL, pickup_desk TEXT NOT NULL, returned INTEGER NOT NULL DEFAULT 0)",
        NULL, NULL, NULL) == SQLITE_OK;
}

void store_close(void) { sqlite3_close(db); }

/* A pilot database always requires a key, including after a restart. */
int store_require_staff(int configured) {
    if (sqlite3_exec(db, "CREATE TABLE IF NOT EXISTS pilot_mode (enabled INTEGER PRIMARY KEY CHECK(enabled=1))",
        NULL, NULL, NULL) != SQLITE_OK) return -1;
    if (configured) {
        return sqlite3_exec(db, "INSERT OR IGNORE INTO pilot_mode VALUES(1)", NULL, NULL, NULL) == SQLITE_OK ? 1 : -1;
    }
    sqlite3_stmt *statement;
    if (sqlite3_prepare_v2(db, "SELECT enabled FROM pilot_mode", -1, &statement, NULL) != SQLITE_OK) return -1;
    int step = sqlite3_step(statement);
    sqlite3_finalize(statement);
    return step == SQLITE_ROW ? 1 : (step == SQLITE_DONE ? 0 : -1);
}

int store_is_returned(const char *reference) {
    sqlite3_stmt *s;
    const char *sql = "SELECT returned FROM reports WHERE id=CAST(substr(?1,4) AS INTEGER)-10 "
                      "AND printf('fi %d',id+10)=?1";
    if (sqlite3_prepare_v2(db, sql, -1, &s, NULL) != SQLITE_OK) return -1;
    sqlite3_bind_text(s, 1, reference, -1, SQLITE_STATIC);
    int rc = sqlite3_step(s);
    int result = rc == SQLITE_ROW ? sqlite3_column_int(s, 0) : (rc == SQLITE_DONE ? 0 : -1);
    sqlite3_finalize(s);
    return result;
}

int store_visit(void (*visit)(const Report *, void *), void *context) {
    sqlite3_stmt *s;
    if (sqlite3_prepare_v2(db, "SELECT id+10,title,category,color,location,lower(location),found_date,pickup_desk "
        "FROM reports WHERE returned=0", -1, &s, NULL) != SQLITE_OK) return 0;
    int rc;
    while ((rc = sqlite3_step(s)) == SQLITE_ROW) {
        Report r = {0};
        r.id = sqlite3_column_int(s, 0);
        snprintf(r.title, sizeof r.title, "%s", sqlite3_column_text(s, 1));
        snprintf(r.category, sizeof r.category, "%s", sqlite3_column_text(s, 2));
        snprintf(r.color, sizeof r.color, "%s", sqlite3_column_text(s, 3));
        snprintf(r.location, sizeof r.location, "%s", sqlite3_column_text(s, 4));
        snprintf(r.location_term, sizeof r.location_term, "%s", sqlite3_column_text(s, 5));
        snprintf(r.found_date, sizeof r.found_date, "%s", sqlite3_column_text(s, 6));
        snprintf(r.pickup_desk, sizeof r.pickup_desk, "%s", sqlite3_column_text(s, 7));
        visit(&r, context);
    }
    sqlite3_finalize(s);
    return rc == SQLITE_DONE;
}

static int receipt_valid(const char *code) {
    if (!code || strlen(code) != 36) return 0;
    for (int i = 0; i < 36; ++i) {
        if (i == 8 || i == 13 || i == 18 || i == 23) {
            if (code[i] != '-') return 0;
        } else if (!strchr("0123456789abcdef", code[i])) return 0;
    }
    return 1;
}

static int valid_date(const char *date) {
    SYSTEMTIME found = {0}, today;
    FILETIME checked;
    unsigned y, m, d;
    if (!date || strlen(date) != 10 || date[4] != '-' || date[7] != '-' ||
        strspn(date, "0123456789-") != 10 || sscanf_s(date, "%4u-%2u-%2u", &y, &m, &d) != 3) return 0;
    char canonical[16], latest[16];
    snprintf(canonical, sizeof canonical, "%04u-%02u-%02u", y, m, d);
    found.wYear = (WORD)y; found.wMonth = (WORD)m; found.wDay = (WORD)d;
    GetLocalTime(&today);
    snprintf(latest, sizeof latest, "%04u-%02u-%02u", today.wYear, today.wMonth, today.wDay);
    return !strcmp(date, canonical) && strcmp(date, latest) <= 0 && SystemTimeToFileTime(&found, &checked);
}

/* Read validated fields while the JSON extraction statement owns their storage. */
static int record_report(sqlite3_stmt *fields, char *json, size_t capacity) {
    const char *values[7];
    for (int i = 0; i < 7; ++i) {
        if (sqlite3_column_type(fields, i) != SQLITE_TEXT) return 400;
        values[i] = (const char *)sqlite3_column_text(fields, i);
        if (strlen(values[i]) != (size_t)sqlite3_column_bytes(fields, i)) return 400;
    }
    const char *title = values[1];
    if (!receipt_valid(values[0]) || !*title || strlen(title) > 96 ||
        strspn(title, " ") == strlen(title) || !valid_date(values[5]) || !sqlite3_column_int(fields, 7)) return 400;
    for (const unsigned char *p = (const unsigned char *)title; *p; ++p) if (*p < 32) return 400;

    sqlite3_stmt *s;
    /* Replaying the same receipt is safe even after a lost HTTP response. */
    const char *sql =
        "INSERT INTO reports(receipt,title,category,color,location,found_date,pickup_desk) VALUES(?,?,?,?,?,?,?) "
        "ON CONFLICT(receipt) DO UPDATE SET receipt=excluded.receipt WHERE "
        "(title,category,color,location,found_date,pickup_desk)="
        "(excluded.title,excluded.category,excluded.color,excluded.location,excluded.found_date,excluded.pickup_desk) "
        "RETURNING id+10,returned";
    if (sqlite3_prepare_v2(db, sql, -1, &s, NULL) != SQLITE_OK) return 500;
    for (int i = 0; i < 7; ++i) sqlite3_bind_text(s, i+1, values[i], -1, SQLITE_TRANSIENT);
    int rc = sqlite3_step(s);
    int status = 500;
    if (rc == SQLITE_ROW) {
        snprintf(json, capacity, "{\"id\":%d,\"returned\":%s}", sqlite3_column_int(s, 0),
            sqlite3_column_int(s, 1) ? "true" : "false");
        status = 200;
    } else if (rc == SQLITE_DONE) status = 409;
    if (sqlite3_finalize(s) != SQLITE_OK) return 500;
    return status;
}

int store_request(DeskAction action, const char *body, char *json, size_t capacity) {
    sqlite3_stmt *s;
    const char *sql = "SELECT json_extract(?1,'$.receipt'),trim(json_extract(?1,'$.title')),json_extract(?1,'$.category'),"
          "json_extract(?1,'$.color'),json_extract(?1,'$.location'),json_extract(?1,'$.foundDate'),json_extract(?1,'$.pickupDesk'),"
          "json_extract(?1,'$.category') IN (SELECT value FROM json_each(?2,'$.categories')) AND "
          "json_extract(?1,'$.color') IN (SELECT value FROM json_each(?2,'$.colors')) AND "
          "json_extract(?1,'$.location') IN (SELECT value FROM json_each(?2,'$.locations')) AND "
          "json_extract(?1,'$.pickupDesk') IN (SELECT value FROM json_each(?2,'$.desks')) AND json_type(?1,'$.title')='text'";
    if (action == RECORD_RETURN) sql = "UPDATE reports SET returned=1 WHERE receipt=json_extract(?1,'$.receipt') RETURNING id+10";
    if (action == CHECK_RECEIPT) sql = "SELECT json_object('id',id+10,'title',title,'pickupDesk',pickup_desk,'returned',returned) "
                                       "FROM reports WHERE receipt=json_extract(?1,'$.receipt')";
    if (action == RETURN_BY_ID) sql = "UPDATE reports SET returned=1 WHERE json_type(?1,'$.id')='integer' "
                                      "AND id=json_extract(?1,'$.id')-10 RETURNING id+10";
    if (action == LIST_INVENTORY) sql =
        "SELECT json_object('reports', json_group_array(json_object("
        "'id',id+10,'title',title,'location',location,'foundDate',found_date,'pickupDesk',pickup_desk,'returned',returned))) "
        "FROM (SELECT * FROM reports WHERE (json_extract(?1,'$.reference') IS NOT NULL "
        "OR returned=(json_extract(?1,'$.status')='returned')) "
        "AND id<coalesce(json_extract(?1,'$.before')-10,9223372036854775807) "
        "AND (json_extract(?1,'$.reference') IS NULL OR id=json_extract(?1,'$.reference')-10) "
        "ORDER BY id DESC LIMIT 20)";
    if (sqlite3_prepare_v2(db, "SELECT json_valid(?1)", -1, &s, NULL) != SQLITE_OK) return 500;
    sqlite3_bind_text(s, 1, body, -1, SQLITE_STATIC);
    int valid = sqlite3_step(s) == SQLITE_ROW && sqlite3_column_int(s, 0);
    sqlite3_finalize(s);
    if (!valid) return 400;
    if (sqlite3_prepare_v2(db, sql, -1, &s, NULL) != SQLITE_OK) return 500;
    sqlite3_bind_text(s, 1, body, -1, SQLITE_STATIC);
    if (action == CREATE_REPORT) sqlite3_bind_text(s, 2, options, -1, SQLITE_STATIC);
    int rc = sqlite3_step(s);
    int status = 500;
    if (rc == SQLITE_ROW) {
        if (action == CHECK_RECEIPT || action == LIST_INVENTORY) {
            const char *result = (const char *)sqlite3_column_text(s, 0);
            if (result && strlen(result) < capacity) {
                memcpy(json, result, strlen(result) + 1);
                status = 200;
            }
        } else if (action == RECORD_RETURN || action == RETURN_BY_ID) {
            snprintf(json, capacity, "{\"id\":%d,\"returned\":true}", sqlite3_column_int(s, 0));
            status = 200;
        } else status = record_report(s, json, capacity);
    } else if (action != CREATE_REPORT && rc == SQLITE_DONE) status = 404;
    if (sqlite3_finalize(s) != SQLITE_OK) return 500;
    return status;
}
