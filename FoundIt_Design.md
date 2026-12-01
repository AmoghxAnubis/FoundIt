# FoundIt Interface Design

FoundIt uses an Apple-inspired search screen with a light gray canvas, white result cards, and one blue primary action. Search and results share a single column.

## Screen layout

The header shows **FoundIt** on the left and **Campus demo** on the right. The hero reads **Find a lost item.** with the supporting line “Describe it and where you last saw it.”

| Element | Desktop | Mobile below 600 px |
| --- | --- | --- |
| Search form | Show **Item description** above the input, with a search icon inside the field and **Search** to its right. | Stack the full-width field and button below the label. |
| Example buttons | Show **Earbuds near canteen**, **Earbuds near library**, and **Bottle near gym** below the search form. | Use **Canteen**, **Library**, and **Bottle near gym**. Let the buttons wrap. |
| Results heading | Show **Possible matches** with the result count on the right. | Use the same heading and count above the cards. |
| Result cards | Put the item icon to the left of the title, found location, and match tags. | Give the text the full card width. |

### Example results

For `black earbuds near canteen`, the section shows **Possible matches** and **2 results**.

| Rank | Item | Location line | Match tags |
| --- | --- | --- | --- |
| 1 | Black AirPods case | Found at Cafeteria | Item, Location, Color |
| 2 | Black earbuds case | Found at Library | Item, Color |

Keep the page title and search field prominent. Within each result card, give the item name the strongest weight, followed by its found location. Use text labels on the blue tags so the reasons stay readable without color.

Below the match tags, show **Found on** and **Pick up at** with a readable date and the desk name. Let these fields wrap on narrow screens. Display the same calendar date in every time zone.

## Layout and styling

| Element | Specification |
| --- | --- |
| Page | Center a column up to 720 px wide. Use 24 px side padding on desktop and 16 px below 600 px. Leave 48 px above the hero on desktop and 32 px on mobile. |
| Font stack | `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` |
| Hero | Desktop 48 px type with a 52 px line height. Mobile 32 px type with a 36 px line height. |
| Card title | 17 px type with a 22 px line height. |
| Body and input | 16 px type with a 24 px line height. |
| Search controls | Make the field and button 48 px tall with a 12 px corner radius. Use the stronger field border. Give the example buttons 44 px tap targets. |
| Cards | Use 16 px padding, a 16 px corner radius, a 1 px border, and 12 px gaps between cards. Render only the match tags returned by C, in Item, Location, Color order. |

### Colors

| Role | Hex |
| --- | --- |
| Canvas | `#F5F5F7` |
| Card | `#FFFFFF` |
| Text | `#17181B` |
| Muted text | `#535A66` |
| Primary action | `#005BC4` |
| Match tag background | `#EAF3FF` |
| Card border | `#D6D9E0` |
| Search field border | `#858B96` |

## Screen states

| State | Behavior and copy |
| --- | --- |
| Start | Show the labeled field and three example buttons. Each button fills the field and submits its query. |
| Loading | Show “Searching…” in the results area. Disable submission until the request settles. |
| Results | Show **Possible matches**, the result count, and up to three cards in the order returned by C. |
| Unrecognized item | Show “What did you lose?” and suggest adding an item name to the existing description. |
| No reports for a recognized item | Show “No matches found” and explain that the demo has no matching report for the item. |
| Invalid query | Show “Enter an item description” for blank input or “Shorten your description” for a long query. Place the message below the field and keep focus in it. |
| Service error | Show “Search is unavailable” with **Retry**. Preserve the submitted description. |

## Keyboard and feedback

The search screen also links to **Report a found item** and **Record a return**. Result cards show a public FI reference and identify sample data. The intake confirmation includes a copyable private receipt. The return form previews the item and pickup desk before asking the desk to confirm handover.

- Use native controls and submit the form with Enter.
- Give interactive elements a visible 2 px blue focus outline with a 2 px offset.
- Associate inline errors with the input. Announce loading, result count, and errors through a polite live region.
- Verify keyboard navigation order and horizontal overflow at 375 px.
