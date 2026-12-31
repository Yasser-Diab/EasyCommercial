# Excel-like data entry for business applications

**Developer handoff · Interaction design, keyboard map and acceptance tests**

A fast grid lets an operator complete a document from the keyboard, paste blocks from a spreadsheet and review the result before saving. The host application owns the records, calculations and permissions. The grid owns selection, editing, navigation and display.

This guide describes a reusable design. The shortcut table gives a common baseline. The [screen profiles](#screen-profiles) describe the variations used for different jobs. Enable only the commands a screen can safely perform.

[Interaction model](#interaction-model) · [Shortcuts](#keyboard-reference) · [Screen profiles](#screen-profiles) · [Clipboard](#clipboard-and-fill) · [Find and filter](#find-filter-and-sort) · [Layout](#layout-and-accessibility) · [Tests](#acceptance-tests)

## Interaction model

### What the operator sees

Use one thin, horizontally scrollable row of commands above the table. Show a short label and the keyboard shortcut together. Tapping a command must work without a hardware keyboard. Keep the selection in place when a command is pressed. Move Apply and Cancel into easy reach during editing. Show separate document actions such as Save and Full screen outside this row.

**Ctrl+Z** Undo · **Ctrl+Y** Redo · **Space** Open list · **Enter** Apply and move · **Esc** Cancel edit · **Ctrl+D** Fill down · **Ctrl+Shift+D** Fill up · **Ctrl+F** Find

Keep column headings and row numbers visible during scrolling. Draw one strong outline around the active cell and a lighter background over the rest of the selection. Show the current row in the row-number strip. A small status line below the grid shows the selection size, numeric count, sum and average when appropriate.

### Five separate pieces of state

| State | What to keep | Why |
|---|---|---|
| Document | Stable row IDs, typed field values, source links, version and saved baseline | A row keeps its identity after a sort, paste or refresh. |
| View | Ordered visible row IDs, visible column keys, filters, sort, page and scroll position | The same source can support compact, detailed and filtered views. |
| Selection | Anchor, focus, selection kind and active row | A range can grow or shrink in either direction. |
| Editor | Row ID, field key, original typed value, draft text, caret, edit session ID | A cancelled edit can be discarded without losing previous work. |
| Interaction | Open picker, highlighted option, pending cut, current search result and pending focus request | Transient actions can be cancelled and invalidated independently. |

Each column needs a stable key, localized label, type, formatter, parser, validator, alignment, width limits and editability rule. A column may also provide options, a lookup source, a unit converter and a paste policy. Keep a computed column readable and selectable while excluding it from writes.

**Example.** The user filters 200 rows down to rows with IDs 7, 23 and 85. The rectangle on screen spans three visible rows. A fill targets those IDs in that order. No record between IDs 7 and 85 is implicitly selected.

### Editor lifecycle

1. **Select.** A click or navigation key sets the focus cell. A new ordinary selection also replaces the anchor. Shift preserves the anchor.
2. **Begin.** Double-click or F2 starts with the existing value. A printable character starts a replacement draft containing that first character. Record the original raw value before either path.
3. **Type.** Keep the native editor in control of its caret. Asynchronous suggestions and totals may refresh around the editor. Keep its draft intact. Ignore grid commands while a keyboard is composing text.
4. **Commit.** Resolve the chosen option, parse and validate the draft, then apply one change. Advance only after success. An invalid entry retains focus and displays a specific correction.
5. **Cancel.** Esc discards only the active draft and highlighted suggestion. Restore the original value, including an original blank, zero or exact decimal. Keep focus on the same cell. The cancelled draft creates no history, save request or ready row.

**Prevent the blur race.** Invalidate the edit session before moving focus. A later blur, timer, remote suggestion or delayed redraw can act only if it still belongs to that session. A successful Enter followed by blur commits once. An Esc followed by blur commits nothing. A plain click outside a valid text editor can commit, and focus stays with the clicked control.

A live calculation or drawing may update while typing. For this mode keep an exact snapshot of the affected field and any dependent draft changes. Restore that field on cancel without rolling back unrelated changes to the row.

## Keyboard reference

Use the physical key code for command letters where possible. Ctrl+D should work with an Arabic keyboard layout too. Accept Command on platforms that provide it. Preserve platform text-editing and input-method shortcuts when the editor owns the key.

### Selection and movement

| Key | Common behavior | Scope |
|---|---|---|
| Arrow keys | Move one visible cell in the physical direction of the arrow. | Selection |
| Shift+Arrow | Extend or shrink a rectangle from the anchor. | Selection |
| Ctrl+Arrow | Jump to the edge of the next populated run or cross a gap. | Selection |
| Ctrl+Shift+Arrow | Make the same jump while extending the selection. | Selection |
| Home / End | Go to the first / last visible column of this row. | Grids with edge navigation |
| Ctrl+Home / Ctrl+End | Go to the first / last cell in the visible data. | Grids with edge navigation |
| Shift with Home or End | Extend to that edge. Add Ctrl to extend to a corner. | Grids with edge navigation |
| Page Up / Page Down | Move by roughly a viewport, leaving one row of overlap. Shift extends. | Shared entry grid |
| Tab / Shift+Tab | Move to the next / previous column in reading order. | See screen profiles |
| Enter / Shift+Enter | Move down / up where the screen supports reverse movement. | See screen profiles |
| Ctrl+A | Select the visible grid, including off-screen rows. Inside an editor, select text. | Shared entry and specifications |

**Jump rule.** If the adjacent cell contains data, continue to the last populated cell before a gap or boundary. If it is blank, cross the gap and stop at the first populated cell, or at the boundary if there is none. Treat a deliberate zero as data. Ignore untouched placeholder defaults. In a column containing `A, B, C, blank, blank, D, E`, successive Ctrl+Down presses starting at A land on C, D and E.

### Entering values and choosing options

| Key or gesture | Result |
|---|---|
| Click | Select a cell. An explicit dropdown affordance can open a picker immediately. |
| Double-click / F2 | Edit the current value. Select all or place the caret consistently for that control. |
| Printable character | Begin replacement editing and keep the first character. |
| Space | Open a selected choice cell. In an active free-text editor, type a space. |
| Up / Down with a list open | Highlight the previous / next option and scroll it into view. Preserve the original value until acceptance. |
| Home / End in a searchable list | Highlight the first / last matching option where supported. |
| Enter with a highlighted option | Accept the underlying option ID. Apply the movement rule for this editor. |
| Enter on a closed choice cell | Keep the current choice and advance in rapid entry. |
| Enter while editing | Commit a valid value once. Usually advance down. |
| Tab / Shift+Tab while editing | Commit and move horizontally in editors that support it. |
| Shift+Enter in a multiline editor | Insert a line break when the editor supports multiline entry. |
| Esc while editing | Cancel and restore the original value. Keep the surrounding dialog and full-screen view open. |
| Escape outside an editor | Dismiss the innermost menu, picker, search panel or other transient layer. Respect unsaved changes before closing a document. |

### Ranges, history and search

| Key | Action |
|---|---|
| Ctrl+C | Copy the selected rectangle as plain tab-separated text. Selected text inside an editor takes precedence. |
| Ctrl+X | Prepare a cut where range cut is supported. Keep the source available until the destination succeeds. |
| Ctrl+V | Paste from the anchor. A single text fragment in an editor uses the native paste behavior. |
| Ctrl+D | Copy the first selected row down. With a single row selected, use the preceding visible row. |
| Ctrl+Shift+D | Copy the last selected row up. With a single row selected, use the following visible row. |
| Delete / Backspace | Clear the selected editable values in one undoable operation. In an active editor, delete characters. Use an explicit row command to remove rows. |
| Ctrl+Minus | Request removal of eligible rows in the shared grid, subject to confirmation. |
| Ctrl+Z | Undo the last committed grid operation. An active free-text editor uses its own typing history. |
| Ctrl+Y / Ctrl+Shift+Z | Redo the last undone operation. A new committed change clears redo. |
| Ctrl+F | Open Find for the active table. |
| Enter / Shift+Enter in Find | Go to the next / previous matching cell. |
| Enter in Replace | Replace the current match when editing is allowed. |
| Esc in Find | Close Find and return focus to the relevant cell. |
| Ctrl+S | Save editable work-order specifications where the screen registers this command. |

Keep application-wide commands separate. **Ctrl+K** opens global search, **Ctrl+Tab** and **Ctrl+Shift+Tab** switch open tasks, and **F11** toggles application full screen on supported desktops. Reserve **Ctrl+R** for the application's reload behavior. A minimized or hidden grid must never receive commands.

## Screen profiles

Select a profile per workflow. Keep its hints and context menu consistent with the actions actually enabled.

| Profile | Editing and movement | Actions and safeguards |
|---|---|---|
| Offer and invoice entry | Unit opens on one click. Space opens a picker. Enter accepts and advances down. Numeric Up/Down can commit and move. Tab advances when suggestions are closed. | Delete or Backspace clears a rectangle. A full-width selection still clears only the editable values. Support copy and paste, selection fill, field copy and row duplication. |
| Shared items and library | Enter or F2 starts editing. Tab moves horizontally. Shift+Enter can add a line in a text area. | Select all, page navigation, edge navigation, cut, fill, clear and confirmed row deletion. |
| Payment certificates | Enter moves down and Shift+Enter moves up. Accepting a highlighted suggestion can retain the same cell. Esc cancels even with filtered suggestions open. | Delete clears only the selected editable cells. Respect computed cells, previously certified amounts and read-only sorted views. |
| Work-order specifications | Enter advances down. Tab accepts and advances to the next field. Multi-select fields may have Done and Cancel. | Ctrl+S saves specifications. Select all and edge navigation apply. Delete clears allowed fields. A single-row fill can borrow from the row above. |
| Shipment and inspection | Selection supports Shift+Enter upward and Tab horizontally. Numeric shipment and inspection editors may advance down on Tab. Notes support line breaks. | Delete clears allowed cells in both grids. Both can fill a single row from the previous row. |
| Engineering worksheet | Enter moves vertically. Tab wraps to the next row. Shift reverses movement. Keep live calculations and drawings responsive. | Preserve exact source units on cancellation. Respect linked or locked measurements. Enable only supported paste and navigation actions. |

## Clipboard and fill

### Moving data between applications

Copy in the visible row and column order. Separate fields with tabs and records with line breaks. Copy a unit's meaningful label or code according to the destination contract. Keep internal record IDs out of ordinary clipboard text.

1. Normalize Windows and Unix line endings. Split on newlines and tabs, trim cell edges and preserve empty fields between tabs. Skip entirely blank lines in the simple import profile. For embedded tabs or line breaks, supply a quoted import mode or a preview.
2. Resolve the top-left logical destination from the selection. In an Arabic table this is the first column in reading order, on the right.
3. For a larger selection, repeat the source pattern. A single copied value fills the chosen rectangle. A larger pasted block may grow beyond the selection. Check bounds before changing anything.
4. Map data through the visible column order. Keep a protected column in its original position and reject or explicitly skip its write. A locked column must never shift later fields into the wrong destination.
5. Parse typed values, resolve choices and validate the complete change set. Highlight the exact row, column and invalid token. Ask before overwriting existing data when the operation is destructive.
6. Apply one history operation, recalculate affected rows and select the destination. Keep the original selection and values if a batch fails.

**Example.** A 2 × 2 source block is pasted over three visible rows. The same result applies if the middle source records are hidden by filters.

| Visible row | Finish | Quantity |
|---|---|---:|
| 7 | Bronze | 2 |
| 23 | White | 5 |
| 85 | Bronze | 2 |

For a cut, snapshot the source rectangle and show a dashed outline. Resolve the destination against that snapshot before clearing any source cells. When the ranges overlap, clear only the source cells outside the destination. A cancelled or rejected paste leaves the source intact.

### Numeric input

Normalize Arabic-Indic and Eastern Arabic digits, nonbreaking spaces, the Unicode minus sign and Arabic decimal or grouping separators in numeric columns. Keep document references such as `004426` as text. Preserve the raw input while the operator types a partial decimal.

| Input | Intended result |
|---|---|
| `١٬٢٣٤٫٥٠` | 1234.50 |
| `۱۲,۵` | 12.5 for the decimal-comma entry profile |
| `1,234` | 1234 for the grouped-thousands profile |
| `−15.25` | −15.25 where negative values are valid |
| `80%` | 80 percentage points for a 0–100 field |
| Blank | Missing value, distinct from an explicit zero |

Use the document's configured numeric conventions. If an import is ambiguous, show the parsed preview before applying. Keep unit conversion at the typed-data boundary. Store dimensions in one canonical unit and retain the source unit. Switching a display from cm to mm must preserve the measurement.

### Fill commands have different scopes

| Action | Source and targets |
|---|---|
| Fill down | Use the first selected row for the selected columns in the remaining selected rows. |
| Copy field down | Take one field and apply it down the eligible visible rows. Show the affected count first. |
| Copy specifications | Copy reusable specifications to compatible rows. Preserve dimensions, quantities, tags and identities. |
| Duplicate row | Clone editable values into a new record with a new ID. Clear approval, posting and fulfillment links. |
| Drag fill | Preview the destination and highlight existing data that will change. Apply the pattern once on release. |

At a boundary, leave the selection unchanged if the source does not exist. Skip read-only and computed destinations. Database IDs and links stay attached to their original rows.

### Drag to fill and choose a series

1. Show a **3 × 3 px** square in each editable cell’s lower corner, on the right in English and the left in Arabic. Use a larger transparent hit area, especially for touch, and a thin crosshair on hover.
2. As the pointer moves, draw a single outline for the destination. At screen edges scroll the nearest grid. Coalesce movement with the next animation frame. Keep the original values until release. Esc or a cancelled pointer discards the outline.
3. On release, repeat the selected values along the chosen axis. Retain the original source block and the stable identities of the targets. Apply the change through the normal validation and history code.
4. For a serializable number in text or a numeric value, put a small settings icon beyond the last filled cell in the direction of travel. Use a **10 × 10 px** gear with a larger transparent hit area. Float it below the final row when filling down, above the first row when filling up and to the outside when filling across. Leave room for the adjacent text. Plain text needs no settings icon.
5. Offer **Copy Cells** and **Copy Series**. Treat changing this choice as part of the same operation. One Undo should restore all target cells and Redo should reapply the final choice. If the row order changes, verify target identities before applying the alternative.

| Source | Drag | Copy Series result |
|---|---|---|
| W008 | Down three rows | W009, W010, W011 |
| B2 / شقة ٠٠٨ أ | Down two rows | B2 / شقة ٠٠٩ أ, B2 / شقة ٠١٠ أ |
| 10, 15 | Continue to the right | 20, 25 |
| 6, 9 | Up two rows | 3, 0, starting at the nearest target |
| Clear glass | Any direction | Only Copy Cells applies |

Increment the last digit group in a label, preserving leading zeros, script and suffix. Use the difference between two compatible seeds for a regular series. Keep exact decimal precision and avoid converting long serial numbers to floating point. For list fields validate membership before accepting a value.

## Find, filter and sort

**Find.** Search visible rows and columns across the full filtered view, including virtualized rows. List each matching cell with its row number, column label and a short highlighted excerpt. Track matching cells separately from the total number of occurrences. A page size of 100 results keeps the list manageable. Next and Previous move the focus and reveal the target.

**Arabic and mixed scripts.** Use a separate normalized search representation. Apply Unicode compatibility normalization, case folding and whitespace normalization. Support Arabic diacritics, tatweel, common alef variants and both Arabic digit sets. Maintain a mapping from normalized positions to the original text so a highlight or replacement affects the correct characters. Do not rewrite the stored spelling during search.

**Replace.** Treat input as literal text by default. Replace the current match or preview Replace all with the affected rows, occurrences and protected fields. Validate changed units, choices and numeric values through the same rules used for typing. Confirm the batch and make it reversible in one Undo.

**Column filters.** Offer searchable distinct values, multiple selection, an explicit blank option, Select all and Reset. Compute a column's choices with all other filters applied. This lets the user broaden a previous selection. Show active filters and a clear way to reset them.

**Sort.** Toggle ascending, descending and original order. Sort numeric data numerically and codes naturally so W2 precedes W10. Break ties by the previous order and keep empty placeholders at the end. Reconcile the active cell by row ID. For contractual schedules keep a temporary sort separate from a confirmed change of order.

### Dependent lists

Keep the user's search text separate from the chosen ID. Load projects by the selected customer ID. Clearing a search or moving to another field must leave that identity intact. Changing the customer should clear incompatible project and order links. Re-selecting the same customer should preserve them.

Debounce typing, cancel superseded requests and reject late responses by both request version and parent ID. Display distinct loading, empty and failed states. Keep relevant choices when a refresh fails and offer Retry. A long Arabic label should never become a required lookup key for its related records.

## Layout and accessibility

### Reading order and direction

Set direction on the grid, header, dialogs and floating lists. Use one column model to draw header and body. In Arabic, put the row selector on the right and lay columns out from right to left. Right Arrow moves to the screen's right. Tab goes to the next logical field, which usually lies to the left in Arabic. Reverse that movement with Shift+Tab.

Keep codes such as `CL1220-PRJ1542-WO-0001`, numbers, dates and percentages in isolated left-to-right runs inside Arabic cells. Use the document locale to format displayed values. Let mixed-language descriptions determine their own text direction. Keep the column heading aligned with its values when horizontally scrolled.

### Pointer and touch controls

| Gesture | Result |
|---|---|
| Click, then Shift+click a second cell | Select the rectangle between the original anchor and the second cell. |
| Drag across cells | Preview a range. Scroll at the viewport edge, stop on release and handle a cancelled pointer. |
| Hold a cell for two seconds, then drag | Anchor the selection and update its highlight as the finger moves. Keep scrolling at any edge until the finger moves away or lifts. A quick swipe scrolls normally. |
| Hold still for three seconds | Open the cell menu. Dragging with the same finger dismisses it and extends the selection from the original cell. |
| Drag the small corner square | Fill along one axis. See [Drag to fill and choose a series](#drag-to-fill-and-choose-a-series). |
| Click a row number | Select the visible row. Shift+click another row number to extend over whole rows. |
| Right-click a cell or use the row menu | Keep an existing range if the target is inside it. Otherwise select the target before opening its commands. |
| Use the row menu | Offer insert above or below, duplicate, move, copy, paste and delete according to permissions. Confirm destructive changes with the number of rows affected. |
| Drag the column divider | Capture the pointer and change width in the physical drag direction. Use the opposite width delta in RTL. |
| Focus the certificate divider and press Left / Right | Move the edge by 12 pixels, within the configured minimum and maximum. |
| Tap a unit picker or its arrow | Open it in one tap. Tapping an option accepts exactly that entry. |
| Tap Full screen | Keep the current selection, editor, draft and scroll position when entering and leaving the expanded view. |

Make every important command reachable without hovering, dragging or opening a context menu. Offer a visible row action button on touch devices. Let vertical swipes scroll the table without accidentally selecting a range. Keep the active editor and the first useful options visible above the on-screen keyboard. Measure popups after scrolling, zooming, resizing or opening the keyboard. Flip the list above the cell when it has more room there.

### Keeping the editor visible on Android

Reserve space for the on-screen keyboard. In edge-to-edge windows use the larger of the bottom system bar and keyboard insets so the same space is reserved only once. If only the visual viewport changes, use that height for the workspace and open dialogs while the keyboard is visible. Restore normal sizing when it closes.

On focus or a viewport change, measure the field within its scrollable ancestors. Leave room for sticky headings and put suggestions on the side with more space. Reveal the editor only if it would be clipped. Recheck after the keyboard animation. Preserve the caret, draft value and focus throughout. Test the last row in normal and full-screen views and repeat with a hardware keyboard.

### Feedback and focus

- **Selection totals.** Count every selected cell, including blanks. Compute numeric count, sum and average from valid numeric values, including explicit zeros. With `0`, `4`, `blank` and `text`, show four selected, two numeric, sum 4 and average 2. Group incompatible units or suppress the combined sum. Round only the display, for example to four decimal places.
- **Readiness.** Keep one empty insertion row where additions are allowed. Count a row as ready only when its required business fields pass validation. A default unit, placeholder or cancelled edit must never create a saved record.
- **Focus.** Maintain one keyboard entry point for the grid. Expose the active row, column, range, read-only state and invalid fields to assistive technology. Give buttons accessible names. Expose combobox expansion, the listbox and its highlighted option. Distinguish selection and errors with outlines or icons as well as color.
- **Preferences.** Save visible columns, order, widths, row density and wrapping by user and screen. Provide Reset view. Keep sufficient row height for wrapped text and avoid resizing the active row on every keystroke.
- **Long tables.** Render a viewport with a small buffer above and below. Cache row heights by ID and invalidate measurements after width or wrapping changes. Keep an editing row mounted or preserve its draft before recycling it. Scroll to a search target before moving focus to the newly rendered cell.

### Saving and recovery

Give the grid a single path for applying changes from the keyboard, pointer, paste, fill and replacement. For each operation, collect the affected row IDs, field keys, old values and validated new values. Update dependent calculations once. Keep enough history to reverse the entire operation, including inserted rows. Restore the selection after Undo or Redo.

Before saving, finish the current valid edit and check the document version and permissions again on the server. Leave invalid or failed work visible and editable. Retrying a timed-out save must reuse the operation ID to avoid duplicate records. Reject responses for another document or an earlier edit. Keep a dirty indicator until the saved revision is confirmed.

## Acceptance tests

Start with a small fixture containing Arabic and English descriptions, an empty cell, a deliberate zero, a code with leading zeros, a locked amount, a unit selector and a multiline note. Repeat the navigation tests with both layout directions and exercise a long table with off-screen matches.

| Test | Steps | Expected result |
|---|---|---|
| Cancel replacement | Select an existing value, type over it, press Esc and click elsewhere. | The exact old value stays. The click works. Undo has no new entry. |
| Cancel clear | Edit a zero or a precise decimal, erase all characters, then press Esc. | The zero or full original decimal returns. |
| Cancel suggestion | Type in a unit picker, highlight a different unit, press Esc and let a delayed search finish. | Original unit and linked values remain. The menu stays closed and the parent dialog stays open. |
| Fast entry | Type a value, press Enter and immediately type the next one. | Each cell gets its own value, including the first character. The former cell commits once. |
| Keyboard ownership | Enter Arabic text with an input method, move the caret and confirm the composition. | Composition completes without triggering movement or a grid command. |
| Selection | Filter to three nonadjacent records. Extend the selection down, reverse direction and fill. | Only the final visible range changes. Undo restores all affected cells together. |
| Paste | Paste two rows containing an Arabic number, a blank field and a leading-zero code across a locked column. | Fields stay aligned. The protected value survives. Any rejected batch leaves the source intact. |
| Overlapping cut | Move a three-cell range down one row, then undo. | The destination contains the original three values in order. Undo restores the previous rectangle. |
| Navigation | Test Ctrl+Down across data and blanks. Test Left, Right and Tab in Arabic. | Jumps follow the populated runs. Arrows follow physical direction and Tab follows reading order. |
| Dependent lists | Pick a customer with a long Arabic name, select a project and refocus the customer. Switch quickly to a second customer while the first request is delayed. | The first choice survives refocusing. Only the second customer's projects appear after the switch. |
| Scroll and resize | Open a picker on the bottom row, show the mobile keyboard and scroll. Resize a column and switch full screen. | The picker follows the field, headings stay aligned and the draft survives layout changes. |
| Search all rows | Search for an off-screen Arabic phrase with and without diacritics. Replace editable occurrences and undo. | The correct text is revealed, locked values stay intact and Undo restores the original spelling. |
| Save failure | Simulate a failed save and retry. Reopen the document. | Drafts survive the failure. Exactly one copy is saved and the insertion row stays empty. |
| Touch range | Swipe normally, then hold for two seconds and drag across four cells. | A normal swipe scrolls. The second gesture selects four cells. |
| Series and Undo | Fill W008 down, switch to Copy Series and undo once. Repeat with plain text. | The old range is restored. Plain text never opens a series menu. |

Run keyboard tests with real focus, blur, input, pointer and composition events. Include actual touch devices when verifying a native keyboard or sharing surface. A passing calculation test alone cannot establish that focus and event ordering work correctly.
