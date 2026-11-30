#include "matcher.h"
#include <stdlib.h>
#include <string.h>

static const Report reports[] = {
    {1, "Black AirPods case", "earbuds", "black", "Cafeteria", "cafeteria"},
    {2, "Black earbuds case", "earbuds", "black", "Library", "library"},
    {3, "Blue water bottle", "water bottle", "blue", "Gym", "gym"},
    {4, "Green water bottle", "water bottle", "green", "Library", "library"},
    {5, "Red umbrella", "umbrella", "red", "Main Gate", "main gate"},
    {6, "Grey calculator", "calculator", "grey", "Lecture Hall", "lecture hall"},
    {7, "Black charger", "charger", "black", "Computer Lab", "computer lab"},
    {8, "Silver keys", "keys", "silver", "Main Gate", "main gate"},
    {9, "Brown wallet", "wallet", "brown", "Cafeteria", "cafeteria"},
    {10, "White notebook", "notebook", "white", "Library", "library"}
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
        {"earbuds", "airpods"}, {"cafeteria", "canteen"}, {"water bottle", "bottle"}
    };
    if (contains_term(query, term)) return 1;
    for (size_t i = 0; i < sizeof aliases / sizeof aliases[0]; ++i) {
        if (strcmp(term, aliases[i].term) == 0 && contains_term(query, aliases[i].alias))
            return 1;
    }
    return 0;
}

static int compare_matches(const void *left, const void *right) {
    const Match *a = left, *b = right;
    if (a->score != b->score) return b->score - a->score;
    return a->report->id - b->report->id;
}

int rank_reports(const char *query, size_t length, Match matches[MATCH_LIMIT]) {
    char normalized[QUERY_LIMIT + 1];
    Match eligible[sizeof reports / sizeof reports[0]];
    size_t count = 0;
    if (length > QUERY_LIMIT || !normalize(query, length, normalized)) return -1;

    for (size_t i = 0; i < sizeof reports / sizeof reports[0]; ++i) {
        const Report *r = &reports[i];
        if (!matches_term(normalized, r->category)) continue;
        int place = matches_term(normalized, r->location_term);
        int color = contains_term(normalized, r->color);
        eligible[count++] = (Match){r, 5 + 3 * place + 2 * color, place, color};
    }
    qsort(eligible, count, sizeof eligible[0], compare_matches);
    if (count > MATCH_LIMIT) count = MATCH_LIMIT;
    memcpy(matches, eligible, count * sizeof matches[0]);
    return (int)count;
}
