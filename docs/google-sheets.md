# Connect Google Sheets

Without Google Sheets, the API keeps donations in memory and loses them on restart. These steps connect a sheet.

1. In [Google Cloud](https://console.cloud.google.com/), create a project and enable the Google Sheets API.
2. Create a service account, then add a JSON key under Keys.
3. Create a Google Sheet and share it with the service account's `client_email` as Editor.
4. Fill in `.env`:

   ```sh
   GOOGLE_CLIENT_EMAIL=donation-api@your-project.iam.gserviceaccount.com
   # private_key from the JSON file, on one line, keeping the \n sequences
   GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----\n"
   # the id in docs.google.com/spreadsheets/d/<id>/edit
   GOOGLE_SHEET_ID=your-sheet-id
   ```

5. Restart with `make dev`.

The sheet has one row per donation, with these columns: Date, Checkout session, Donor name, Donor email, Amount, Currency, Receipt sent at, Refunded and Refunded at. A sheet made before refunds were added gets the last two headers on the next donation or refund, and its existing rows stay as they are.

The API writes cells as plain text (`valueInputOption: RAW`), so a donor name such as `=HYPERLINK(...)` is stored as text and never runs as a formula.

[Back to the README](../README.md)
