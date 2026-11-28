# Connect your Google Sheet

Open your private workbook on a computer for the one-time setup. For a fresh installation, create two tabs and paste the following tab-separated headers into A1. Format the `barcode` column as plain text before recording products.

**Meals**

```text
id	date	meal	name	portion	servings	calories	protein_g	carbs_g	fat_g	source	source_url	barcode	entry_method	updated_at
```

**Goals**

```text
id	calories	protein_g	carbs_g	fat_g	updated_at
```

 Meals and goals saved before connecting will be copied into the workbook when pairing succeeds.

1. In the workbook, select **Extensions → Apps Script**. Replace the contents of `Code.gs` with the Fennel connection script and save.
2. Reload the workbook. Select **Fennel → Show connection key**. Approve Google's access prompt for your script and copy the key from the dialog.
3. In the Apps Script editor, select **Deploy → New deployment**. Select **Web app**, choose **Execute as me**, and set **Who has access** to **Anyone**. The script requires your connection key for every read and write. This deployment setting applies to the script endpoint. Keep the spreadsheet's Drive sharing restricted.
4. Select **Deploy** and copy the **Web app URL** ending in `/exec`. In Fennel’s Google Sheets settings, paste the URL and key and connect.

If your Google Workspace administrator restricts anonymous web app deployments, pairing requires an account that permits this setting. [Google Apps Script web app deployment guide](https://developers.google.com/apps-script/guides/web)

## Data for agents

Agents with permission to read your spreadsheet can use its two visible tabs. Row 1 holds the field names. Keep the names and column order when writing from another tool.

- Each **Meals** row represents one logged food. The four nutrition values are totals for the logged amount in `servings`. To recover the reference portion's values, divide by `servings`. `date` is the local calendar day in YYYY-MM-DD form. `updated_at` is UTC. Keep barcodes as text to preserve leading zeroes.
- **Goals** contains the current daily targets under ID `daily`. Calories are in kcal. Protein, carbohydrates and fat are in grams.
- Use a UUID for each new food. Meal names are `Breakfast`, `Lunch`, `Dinner` or `Snacks`. Entry methods are `search`, `manual`, `voice`, `photo`, `description` and `recent`. Use `manual` when adding a row directly. Store a new UTC ISO timestamp whenever updating a row via the Sheets API.
- For direct agent updates, the bridge supports a conditional write using the previous `updated_at`. Duplicate saves are idempotent. Deleted IDs appear in a hidden metadata tab so delayed saves cannot recreate them.

## Bridge protocol

Send JSON by POST to the web app URL, put the connection key in the body, and follow Google's ContentService redirect to read the JSON reply. Use this key only from trusted server code.

| Operation | JSON fields in addition to token | Success response |
| --- | --- | --- |
| Read | `action: "read"` | `{ok:true,spreadsheetUrl,meals,goals}` |
| Save | `action: "upsert", table, record, expectedUpdatedAt` | `{ok:true,id}` |
| Delete | `action: "delete", table, id, expectedUpdatedAt` | `{ok:true,id}` |

`table` is `Meals` or `Goals`. For creation, pass `expectedUpdatedAt: null`. For changes, send the previous version timestamp. On a conflict, reload the current row before making another edit. Google can return HTTP 200 with an application error. A successful operation always has `ok:true`.
