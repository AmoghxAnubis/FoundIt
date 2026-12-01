#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "matcher.h"
#include "store.h"

enum { DESK_LIMIT = 2048 };
static const char *staff_key;

static int send_all(SOCKET client, const char *data, int remaining) {
    while (remaining > 0) {
        int sent = send(client, data, remaining, 0);
        if (sent <= 0) return 0;
        remaining -= sent;
        data += sent;
    }
    return 1;
}

static void respond(SOCKET client, const char *status, const char *json) {
    char header[256];
    int size = (int)strlen(json);
    int n = snprintf(header, sizeof header,
        "HTTP/1.1 %s\r\nContent-Type: application/json; charset=utf-8\r\n"
        "Cache-Control: no-store\r\nContent-Length: %d\r\nConnection: close\r\n\r\n", status, size);
    if (send_all(client, header, n)) send_all(client, json, size);
}

static void bad_request(SOCKET client) {
    respond(client, "400 Bad Request", "{\"error\":\"Invalid request\"}");
}

static void respond_matches(SOCKET client, const char *query, size_t length) {
    Match matches[MATCH_LIMIT];
    EmptyReason empty_reason;
    int count = rank_reports(query, length, matches, &empty_reason, staff_key == NULL);
    if (count == -2) {
        respond(client, "503 Service Unavailable", "{\"error\":\"Report storage is unavailable\"}");
        return;
    }
    if (count < 0) {
        respond(client, "400 Bad Request", "{\"error\":\"Enter an item description\"}");
        return;
    }
    if (count == 0) {
        static const char *const reasons[] = {"item_unrecognized", "no_reports", "unknown_reference", "returned"};
        char result[80];
        snprintf(result, sizeof result, "{\"matches\":[],\"emptyReason\":\"%s\"}", reasons[empty_reason]);
        respond(client, "200 OK", result);
        return;
    }
    char json[2048] = "{\"matches\":[";
    size_t used = strlen(json);
    for (int i = 0; i < count; ++i) {
        const Match *m = &matches[i];
        /* New titles may contain quotes and backslashes. Controls are rejected at intake. */
        char title[2 * sizeof m->report.title];
        char *out = title;
        for (const char *p = m->report.title; *p; ++p) {
            if (*p == '"' || *p == '\\') *out++ = '\\';
            *out++ = *p;
        }
        *out = '\0';
        int n = snprintf(json + used, sizeof json - used,
            "%s{\"id\":%d,\"title\":\"%s\",\"location\":\"%s\",\"score\":%d,\"category\":\"%s\",\"sample\":%s,"
            "\"foundDate\":\"%s\",\"pickupDesk\":\"%s\",\"reasons\":[\"%s\"%s%s]}",
            i ? "," : "", m->report.id, title, m->report.location,
            m->score, m->report.category, m->report.id <= 10 ? "true" : "false",
            m->report.found_date, m->report.pickup_desk, m->score ? "item" : "reference",
            m->location_match ? ",\"location\"" : "", m->color_match ? ",\"color\"" : "");
        if (n < 0 || (size_t)n + 3 > sizeof json - used) {
            respond(client, "500 Internal Server Error", "{\"error\":\"Result too large\"}");
            return;
        }
        used += (size_t)n;
    }
    memcpy(json + used, "]}", 3);
    respond(client, "200 OK", json);
}

/* Saturate at the first disallowed size even for very long decimal values. */
static int parse_length(const char *value) {
    int length = 0;
    while (*value == ' ' || *value == '\t') ++value;
    if (*value < '0' || *value > '9') return -1;
    while (*value >= '0' && *value <= '9') {
        if (length <= DESK_LIMIT) length = length * 10 + (*value - '0');
        ++value;
    }
    while (*value == ' ' || *value == '\t') ++value;
    return *value ? -1 : length;
}

static int check_staff_key(const char *value) {
    value += strspn(value, " \t");
    if (!staff_key || strlen(value) != strlen(staff_key)) return 0;
    unsigned char difference = 0;
    for (size_t i = 0; staff_key[i]; ++i) difference |= (unsigned char)(staff_key[i] ^ value[i]);
    return difference == 0;
}

static void handle_client(SOCKET client) {
    char buffer[8193] = {0};
    int used = 0;
    char *body;
    while (!(body = strstr(buffer, "\r\n\r\n"))) {
        if (used == sizeof buffer - 1) {
            respond(client, "431 Request Header Fields Too Large", "{\"error\":\"Headers too large\"}");
            return;
        }
        int n = recv(client, buffer + used, (int)sizeof buffer - 1 - used, 0);
        if (n <= 0) { bad_request(client); return; }
        used += n;
        buffer[used] = '\0';
    }
    body += 4;
    char *line = strstr(buffer, "\r\n");
    *line = '\0';
    char method[16], path[2048], version[16], extra;
    if (sscanf_s(buffer, "%15s %2047s %15s %c", method, (unsigned)sizeof method,
        path, (unsigned)sizeof path, version, (unsigned)sizeof version, &extra, 1u) != 3 ||
        (strcmp(version, "HTTP/1.1") && strcmp(version, "HTTP/1.0"))) {
        bad_request(client); return;
    }
    if (!strcmp(method, "GET") && !strcmp(path, "/desk/options")) {
        respond(client, "200 OK", store_options()); return;
    }
    if (!strcmp(method, "GET") && !strcmp(path, "/desk/mode")) {
        respond(client, "200 OK", staff_key ? "{\"mode\":\"pilot\"}" : "{\"mode\":\"demo\"}");
        return;
    }
    DeskAction action = CREATE_REPORT;
    if (!strcmp(path, "/desk/return")) action = RECORD_RETURN;
    if (!strcmp(path, "/desk/receipt")) action = CHECK_RECEIPT;
    if (!strcmp(path, "/desk/inventory")) action = LIST_INVENTORY;
    if (!strcmp(path, "/desk/return-by-id")) action = RETURN_BY_ID;
    int desk = action != CREATE_REPORT || strcmp(path, "/desk/report") == 0;
    if (!desk && strcmp(path, "/match")) {
        respond(client, "404 Not Found", "{\"error\":\"Unknown endpoint\"}"); return;
    }
    if (strcmp(method, "POST")) {
        respond(client, "405 Method Not Allowed", "{\"error\":\"Use POST\"}"); return;
    }
    int length = -1;
    int desk_header = 0;
    int staff_authorized = 0;
    for (line += 2; line < body - 2;) {
        char *end = strstr(line, "\r\n");
        *end = '\0';
        char *colon = strchr(line, ':');
        if (!colon) { bad_request(client); return; }
        *colon = '\0';
        if (_stricmp(line, "Content-Length") == 0) {
            if (length >= 0 || (length = parse_length(colon + 1)) < 0) {
                bad_request(client); return;
            }
        } else if (_stricmp(line, "X-FoundIt-Action") == 0) {
            const char *value = colon + 1;
            value += strspn(value, " \t");
            desk_header = strcmp(value, "desk") == 0;
        } else if (_stricmp(line, "X-FoundIt-Staff") == 0) {
            staff_authorized = check_staff_key(colon + 1);
        } else if (_stricmp(line, "Transfer-Encoding") == 0) {
            bad_request(client); return;
        }
        line = end + 2;
    }
    if (length < 0) { bad_request(client); return; }
    if (desk && !desk_header) { bad_request(client); return; }
    if (desk && (staff_key || action == LIST_INVENTORY || action == RETURN_BY_ID) && !staff_authorized) {
        respond(client, "403 Forbidden", "{\"error\":\"Enter a valid staff access key.\"}");
        return;
    }
    if (length > (desk ? DESK_LIMIT : QUERY_LIMIT)) {
        respond(client, "413 Payload Too Large", "{\"error\":\"Shorten your description\"}"); return;
    }
    char query[DESK_LIMIT + 1];
    int received = used - (int)(body - buffer);
    if (received > length) received = length;
    memcpy(query, body, (size_t)received);
    while (received < length) {
        int n = recv(client, query + received, length - received, 0);
        if (n <= 0) { bad_request(client); return; }
        received += n;
    }
    if (!desk) { respond_matches(client, query, (size_t)length); return; }
    query[length] = '\0';
    if (memchr(query, 0, (size_t)length) ||
        !MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, query, length, NULL, 0)) {
        bad_request(client); return;
    }
    char result[16384];
    switch (store_request(action, query, result, sizeof result)) {
        case 200: respond(client, "200 OK", result); break;
        case 400: respond(client, "400 Bad Request", "{\"error\":\"Check the report fields and found date.\"}"); break;
        case 404: respond(client, "404 Not Found", action == RETURN_BY_ID
            ? "{\"error\":\"No report has that reference.\"}" : "{\"error\":\"No report matches that private receipt.\"}"); break;
        case 409: respond(client, "409 Conflict", "{\"error\":\"This receipt already belongs to a different report.\"}"); break;
        default: respond(client, "503 Service Unavailable", "{\"error\":\"Report storage is unavailable. Try again.\"}"); break;
    }
}

int main(int argc, char **argv) {
    char key_buffer[129];
    size_t key_size;
    if (getenv_s(&key_size, key_buffer, sizeof key_buffer, "FOUNDIT_STAFF_KEY") != 0 ||
        (key_size && (key_size < 33 ||
        strspn(key_buffer, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-") != key_size - 1))) {
        fputs("FOUNDIT_STAFF_KEY must contain 32 to 128 letters, digits, underscores or hyphens.\n", stderr);
        return EXIT_FAILURE;
    }
    staff_key = key_size ? key_buffer : NULL;
    int port = 8080;
    if (argc == 3 && strcmp(argv[1], "--port") == 0) {
        char *end;
        long value = strtol(argv[2], &end, 10);
        if (end == argv[2] || *end || value < 0 || value > 65535) return EXIT_FAILURE;
        port = (int)value;
    } else if (argc != 1) {
        fprintf(stderr, "Usage: foundit.exe [--port 0-65535]\n");
        return EXIT_FAILURE;
    }
    WSADATA data;
    if (WSAStartup(MAKEWORD(2, 2), &data) != 0) return EXIT_FAILURE;
    SOCKET server = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    struct sockaddr_in address = {0};
    address.sin_family = AF_INET;
    address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    address.sin_port = htons((u_short)port);
    int address_size = sizeof address;
    if (server == INVALID_SOCKET || bind(server, (struct sockaddr *)&address, sizeof address) ||
        listen(server, SOMAXCONN) || getsockname(server, (struct sockaddr *)&address, &address_size)) {
        fprintf(stderr, "Cannot listen on 127.0.0.1:%d (Winsock %d)\n", port, WSAGetLastError());
        if (server != INVALID_SOCKET) closesocket(server);
        WSACleanup();
        return EXIT_FAILURE;
    }
    char *storage = NULL;
    size_t storage_size;
    int opened = _dupenv_s(&storage, &storage_size, "FOUNDIT_DB") == 0 &&
        store_open(storage ? storage : "foundit.sqlite3");
    free(storage);
    if (!opened) {
        fprintf(stderr, "Could not open the FoundIt report database.\n");
        closesocket(server); store_close(); WSACleanup(); return EXIT_FAILURE;
    }
    int requires_staff = store_require_staff(staff_key != NULL);
    if (requires_staff < 0 || (requires_staff && !staff_key)) {
        fputs(requires_staff < 0 ? "Could not read or set the database mode.\n"
            : "This pilot database requires FOUNDIT_STAFF_KEY.\n", stderr);
        closesocket(server); store_close(); WSACleanup(); return EXIT_FAILURE;
    }
    printf("FoundIt listening on http://127.0.0.1:%u\n", (unsigned)ntohs(address.sin_port));
    fflush(stdout);
    for (;;) {
        SOCKET client = accept(server, NULL, NULL);
        if (client == INVALID_SOCKET) break;
        DWORD timeout = 5000;
        setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, (const char *)&timeout, sizeof timeout);
        setsockopt(client, SOL_SOCKET, SO_SNDTIMEO, (const char *)&timeout, sizeof timeout);
        handle_client(client);
        shutdown(client, SD_SEND);
        closesocket(client);
    }
    closesocket(server);
    store_close();
    WSACleanup();
    return EXIT_FAILURE;
}
