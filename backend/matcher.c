#include "matcher.h"
#include "store.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static const Report reports[] = {
    {1, "Black AirPods case", "earbuds", "black", "Cafeteria", "cafeteria", "2026-11-26", "Student Services desk"},
    {2, "Black earbuds case", "earbuds", "black", "Library", "library", "2026-11-28", "Library circulation desk"},
    {3, "Blue water bottle", "water bottle", "blue", "Gym", "gym", "2026-11-27", "Gym reception"},
    {4, "Green water bottle", "water bottle", "green", "Library", "library", "2026-11-25", "Library circulation desk"},
    {5, "Red umbrella", "umbrella", "red", "Main Gate", "main gate", "2026-11-24", "Main Gate security desk"},
    {6, "Grey calculator", "calculator", "grey", "Lecture Hall", "lecture hall", "2026-11-23", "Student Services desk"},
    {7, "Black charger", "charger", "black", "Computer Lab", "computer lab", "2026-11-26", "Computer Lab help desk"},
    {8, "Silver keys", "keys", "silver", "Main Gate", "main gate", "2026-11-29", "Main Gate security desk"},
    {9, "Brown wallet", "wallet", "brown", "Cafeteria", "cafeteria", "2026-11-27", "Student Services desk"},
    {10, "White notebook", "notebook", "white", "Library", "library", "2026-11-28", "Library circulation desk"}
};

/* Collapse separator runs so spaces delimit both tokens and phrases. */
static int normalize(const char *input, size_t length, char *output) {
    size_t used = 0;
    for (size_t i = 0; i < length; ++i) {
        unsigned char c = (unsigned char)input[i];
        if (c >= 'A' && c <= 'Z') c += 'a' - 'A';
        if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) {
            output[used++] = (char)c;
        } else if (used && output[used - 1] != ' ') {
            output[used++] = ' ';
        }
    }
    output[used] = '\0';
    return used != 0;
}

static int contains_term(const char *query, const char *term) {
    size_t length = strlen(term);
    for (const char *p = query; *p; ++p) {
        if ((p == query || p[-1] == ' ') && strncmp(p, term, length) == 0 &&
            (p[length] == ' ' || p[length] == '\0')) return 1;
    }
    return 0;
}

static int matches_term(const char *query, const char *term) {
    static const struct { const char *term, *alias; } aliases[] = {
        {"earbuds", "airpods"}, {"earbuds", "airpod"}, {"earbuds", "earbud"},
        {"keys", "key"}, {"water bottle", "bottle"}, {"water bottle", "bottles"},
        {"umbrella", "umbrellas"}, {"calculator", "calculators"}, {"charger", "chargers"},
        {"wallet", "wallets"}, {"notebook", "notebooks"}, {"grey", "gray"},
        {"cafeteria", "canteen"}, {"skateboard", "skateboards"}, {"laptop", "laptops"},
        {"backpack", "backpacks"}, {"phone", "phones"}
    };
    if (contains_term(query, term)) return 1;
    for (size_t i = 0; i < sizeof aliases / sizeof aliases[0]; ++i) {
        if (strcmp(term, aliases[i].term) == 0 && contains_term(query, aliases[i].alias))
            return 1;
    }
    return 0;
}

typedef struct {
    const char *query;
    Match *best;
    int count;
} Ranking;

static void consider(const Report *r, void *context) {
    Ranking *ranking = context;
    char reference[32];
    snprintf(reference, sizeof reference, "fi %d", r->id);
    int exact = strcmp(ranking->query, reference) == 0;
    if (!exact && !matches_term(ranking->query, r->category)) return;
    int place = matches_term(ranking->query, r->location_term);
    int color = matches_term(ranking->query, r->color);
    Match candidate = {*r, exact ? 0 : 5 + 3 * place + 2 * color, place, color};
    int pos = 0;
    while (pos < ranking->count) {
        const Match *other = &ranking->best[pos];
        if (candidate.score > other->score || (candidate.score == other->score && r->id < other->report.id)) break;
        ++pos;
    }
    if (pos == MATCH_LIMIT) return;
    if (ranking->count < MATCH_LIMIT) ++ranking->count;
    for (int j = ranking->count - 1; j > pos; --j) ranking->best[j] = ranking->best[j-1];
    ranking->best[pos] = candidate;
}

int rank_reports(const char *query, size_t length, Match matches[MATCH_LIMIT], EmptyReason *empty_reason, int include_samples) {
    char normalized[QUERY_LIMIT + 1];
    Ranking ranking = {normalized, matches, 0};
    *empty_reason = UNKNOWN_ITEM;
    if (length > QUERY_LIMIT || !normalize(query, length, normalized)) return -1;

    size_t end = strlen(normalized);
    if (end && normalized[end-1] == ' ') normalized[end-1] = '\0';
    if (!store_visit(consider, &ranking)) return -2;
    if (!ranking.count && include_samples) {
        for (size_t i = 0; i < sizeof reports / sizeof reports[0]; ++i) consider(&reports[i], &ranking);
    }
    if (!ranking.count) {
        if (strncmp(normalized, "fi ", 3) == 0 && normalized[3] &&
            strspn(normalized + 3, "0123456789") == strlen(normalized + 3)) {
            int returned = store_is_returned(normalized);
            if (returned < 0) return -2;
            *empty_reason = returned ? RETURNED_REFERENCE : UNKNOWN_REFERENCE;
            return 0;
        }
        /* Common campus items that have no report in the demo catalog. */
        static const char *const unreported[] = {"skateboard", "laptop", "backpack", "phone"};
        for (size_t i = 0; i < sizeof unreported / sizeof unreported[0]; ++i) {
            if (matches_term(normalized, unreported[i])) {
                *empty_reason = NO_REPORTS;
                break;
            }
        }
        return 0;
    }
    return ranking.count;
}
