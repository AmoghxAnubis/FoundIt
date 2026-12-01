#ifndef FOUNDIT_STORE_H
#define FOUNDIT_STORE_H

#include "matcher.h"

int store_open(const char *path);
void store_close(void);
const char *store_options(void);
int store_visit(void (*visit)(const Report *, void *), void *context);
/* Writes a JSON response and returns its HTTP status. */
int store_write(int returning, const char *body, char *json, size_t capacity);

#endif
