#ifndef FOUNDIT_MATCHER_H
#define FOUNDIT_MATCHER_H

#include <stddef.h>

enum { QUERY_LIMIT = 120, MATCH_LIMIT = 3 };
typedef enum { UNKNOWN_ITEM, NO_REPORTS, UNKNOWN_REFERENCE, RETURNED_REFERENCE } EmptyReason;

typedef struct {
    int id;
    char title[97], category[32], color[24], location[48];
    char location_term[48], found_date[11], pickup_desk[64];
} Report;

typedef struct {
    Report report;
    int score, location_match, color_match;
} Match;

/* Returns a match count, -1 for invalid input, or -2 for a storage failure. */
int rank_reports(const char *query, size_t length, Match matches[MATCH_LIMIT], EmptyReason *empty_reason, int include_samples);

#endif
