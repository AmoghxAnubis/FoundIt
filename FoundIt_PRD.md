# FoundIt Product Requirements

FoundIt helps students find campus lost-property reports from a short description. The assignment demo uses a React interface and a C backend that ranks ten fictional reports.

## The user experience

A student types what they lost and where they last saw it. FoundIt returns up to three possible matches and explains which details line up. The evaluator can run three example searches from the same screen.

## MVP requirements

| Feature | Requirement |
| --- | --- |
| Search | Accept one description up to 120 UTF-8 bytes. Submit with **Search**, Enter, or an example button. |
| Results | Show the item, found location, and matching details. Preserve the order returned by C. |
| Feedback | Show loading, invalid input, empty results, and an error state with **Retry**. |
| Data | Store ten fictional reports in a read-only C array. Each report has an ID, title, item category, color, found location, found date, and pickup desk. |

## How matching works

1. Lowercase ASCII letters and split on non-alphanumeric characters. Match whole tokens or phrases against a small vocabulary. Map `AirPods` and `earbuds` to the `earbuds` category and `canteen` and `cafeteria` to `cafeteria`.
2. Include a report when its item category matches a recognized query term.
3. Add 5 points for the item category, 3 for location, and 2 for color. Count each field once.
4. Sort by score descending, then by numeric report ID ascending. Return the first three.

Singular and plural forms use explicit aliases, including `key` and `keys`, `earbud` and `earbuds`, and both spellings of gray. Found dates and pickup desks help students tell reports apart after ranking.

## Sample reports

| ID | Title | Found at |
| --- | --- | --- |
| 01 | Black AirPods case | Cafeteria |
| 02 | Black earbuds case | Library |
| 03 | Blue water bottle | Gym |
| 04 | Green water bottle | Library |
| 05 | Red umbrella | Main Gate |
| 06 | Grey calculator | Lecture Hall |
| 07 | Black charger | Computer Lab |
| 08 | Silver keys | Main Gate |
| 09 | Brown wallet | Cafeteria |
| 10 | White notebook | Library |

## Interface contract

Run the React dev server and the C HTTP server locally. React posts to `/match` through the Vite dev proxy. The C server listens on `127.0.0.1:8080` using Winsock. Send the raw query with `Content-Type: text/plain; charset=utf-8`. All responses are JSON.

### Example request

```http
POST /match HTTP/1.1
Host: 127.0.0.1:8080
Content-Type: text/plain; charset=utf-8
Content-Length: 26

black earbuds near canteen
```

### Example response

HTTP `200 OK`

```json
{
  "matches": [
    {
      "id": 1,
      "title": "Black AirPods case",
      "location": "Cafeteria",
      "foundDate": "2026-11-26",
      "pickupDesk": "Student Services desk",
      "score": 10,
      "reasons": ["item", "location", "color"]
    },
    {
      "id": 2,
      "title": "Black earbuds case",
      "location": "Library",
      "foundDate": "2026-11-28",
      "pickupDesk": "Library circulation desk",
      "score": 7,
      "reasons": ["item", "color"]
    }
  ]
}
```

| Status | Behavior |
| --- | --- |
| `200` | Return a `matches` array. When it is empty, include `emptyReason`. Use `item_unrecognized` when the description has no recognized item term, or `no_reports` when it names a recognized item with no report. |
| `400` | A query with no ASCII letter or digit is invalid. Return an `error` string field. |
| `413` | A body over 120 bytes is too large. Return an `error` string field. |

## Build order

| Time | Task |
| --- | --- |
| 45 min | Write the report array, alias lookup, field scoring, and deterministic sort in C. |
| 45 min | Wire the C endpoint. Read the complete declared body before ranking and verify responses with `curl`. |
| 60 min | Build the React form, ranked cards, example buttons, and feedback states. |
| 20 min | Check the rankings and a narrow viewport. Start both servers from fresh terminals. |

## Acceptance checks

| Scenario | Expected result |
| --- | --- |
| `black earbuds near canteen` | Report 01 scores 10, followed by 02 with 7. |
| `black earbuds near library` | Report 02 scores 10, followed by 01 with 7. |
| `blue water bottle near gym` | Report 03 scores 10, followed by 04 with 5. |
| `earbuds` | Reports 01 and 02 both score 5. Report 01 appears first. |
| `purple skateboard` | The UI shows the empty results state. |
| `black near library` | The UI asks for the item name and preserves the description. |
| `silver key near main gate` | Report 08 scores 10 and shows its found date and pickup desk. |
| Blank or punctuation-only input | The query is rejected. |
| C server stopped | The UI shows an error and preserves the query for **Retry**. |
