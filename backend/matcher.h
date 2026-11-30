#ifndef FOUNDIT_MATCHER_H
#define FOUNDIT_MATCHER_H

#include <stddef.h>

enum { QUERY_LIMIT = 120, MATCH_LIMIT = 3 };

typedef struct {
    int id;
    const char *title, *category, *color, *location;
    const char *location_term, *found_date, *pickup_desk;
} Report;

typedef struct {
    const Report *report;
    int score, location_match, color_match;
} Match;

/* Returns a match count, or -1 for an invalid description. */
int rank_reports(const char *query, size_t length, Match matches[MATCH_LIMIT], int *item_recognized);

#endif
