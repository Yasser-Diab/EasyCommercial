# EasyCommercial

EasyCommercial runs on Windows and Android. The production clients use the Cloudflare company service. Local fixtures are intended for development and testing.

## Employee access

Open **Settings → Users and permissions** (**الإعدادات ← المستخدمون والصلاحيات**) as a company administrator. Find the employee by name or ID, choose **Edit**, then **Save access** when done.

- Configure viewing, creation, editing and deletion separately for offers, invoices, contractor claims and payments. Clearing **View** clears that row’s other actions. **Block all** and **View only** set the document permissions. Review project assignments and administrative settings separately.
- Existing employees without commercial grants keep read-only commercial access until you save their permissions. Existing creation rights continue to apply until configured. An explicitly blocked account stays blocked. Assign access to new employees before they start work.
- **Delete** covers records in the employee’s permitted scope regardless of author. A linked payment requires separate payment deletion rights. Project assignments, workflow permissions, locks and linked-document safeguards still apply. Financial reports also require permission to their source records.
- The company service checks the saved policy on each request. The application refreshes permissions on focus. The user can return to the desktop and reopen a screen after an access change.

On Android, hold a cell for two seconds, then drag to select. Move close to an edge to scroll slowly, moving farther to increase speed. Hold still for three seconds to open cell actions. Dragging dismisses the menu and continues selection.

Run `node scripts/test-document-permissions.cjs` to check employee defaults, project restrictions and linked payments in memory. The local company runtime and desktop tests also exercise saving permissions and access from an active session.

## Delivery notes and projects

- **Save all** saves individual documents for the selected customer or project, including matching results on later pages. Search, date, status and type filters apply wherever available.
- **حفظ حصر التحميل** creates one PDF or Excel file for the same selection. Shared project, building and unit names appear in the heading. Varying locations stay in the table. The loading order column keeps digits and leading zeroes.
- Area defaults to measured dimensions. You can hide it or apply an editable minimum in square metres to each completed opening. Split loads show their components. An opening contributes to quantity and area only once, on completion.
- Quantity takeoffs include confirmed manual delivery notes. A corresponding linked shipment is counted once.
- Under **Projects → Project details → Invoices in takeoff and progress**, select active, reference only or closed and save. Reference and closed invoices are omitted from operational takeoffs and progress. Closing also prevents new orders. Reopening restores inclusion. Invoice accounting, previous delivery notes and the project itself are preserved.

## Development

Use Node.js 24, npm 11 and PowerShell on Windows. Run `npm ci`, then `npm run build:web`. Use isolated data for testing. The production configuration points to live services.

| Command | Scope |
| --- | --- |
| `npm run test:cloud` | Local account, company and chat tests |
| `node scripts/test_project_operations.cjs` | Operations, delivery exports, manual receipts and invoice status |
| `npm run test:delivery-cards` | Desktop and mobile-width tests with Playwright and Chrome |
| `npm run app:check` | Version, tools, signing and GitHub checks without publication |

Set `PLAYWRIGHT_MODULE` to the path to an installed Playwright package if it is outside the checkout. Set `EC_TEST_BROWSER` to use another installed Chromium channel. See [the entry grid guide](ENTRY%20GRID.md) for spreadsheet behavior.

## Production release

Run releases from the main Git checkout. Git for Windows, authenticated GitHub and Cloudflare access, JDK 21, Android SDK platform 35, build tools 36.0.0, the previous updater files and the original encrypted Android signing identity are required. Keep signing, credentials and backups outside version control.

1. Prepare a higher version with `npm run updates:version -- X.Y.Z` and review both languages in `config/release.json`. Review the complete working tree before building.
2. Test and deploy required company Worker changes separately before distributing clients. `node scripts/cloud-production.cjs live` prepares the Worker configuration without uploading. Verify the target account and bindings and dry-run the production deployment.
3. Run `npm.cmd run app` for the Windows and Android release. It checks the main branch and destination, tests the cloud application, commits reviewed source changes, builds the clients and verifies the source is unchanged. It publishes the update files to Cloudflare, pushes the matching commit to [EasyCommercial](https://github.com/Yasser-Diab/EasyCommercial) and checks the remote commit. It never force pushes. The Windows installer remains unsigned and Android uses the existing legacy signing channel.
4. If Cloudflare publication succeeds but the GitHub push fails, fix Git access and run `npm.cmd run app:push` from that clean build commit. Published installers must never be replaced.

New source locations and file types must be reviewed in `scripts/release-git.cjs`. Release archives, generated installers, private runtime files and temporary directories do not belong in the Git repository.
