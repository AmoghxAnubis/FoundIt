#ifndef FOUNDIT_STORE_H
#define FOUNDIT_STORE_H

#include "matcher.h"

int store_open(const char *path);
int store_require_staff(int configured);
void store_close(void);
const char *store_options(void);
int store_visit(void (*visit)(const Report *, void *), void *context);
int store_is_returned(const char *reference);
/* Writes a JSON response and returns its HTTP status. */
typedef enum { CREATE_REPORT, CHECK_RECEIPT, RECORD_RETURN, LIST_INVENTORY, RETURN_BY_ID } DeskAction;
int store_request(DeskAction action, const char *body, char *json, size_t capacity);

#endif
