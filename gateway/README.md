# Private gateway

This Worker runs behind an owner-private ChatGPT Sites identity gateway. The production web entry point lives on Vercel. Configure the binding, secrets, origin, and migrations as described in the root README.

Browser authorization is served by `/web/authorize`. The private service routes `/api/web-session`, `/api/web-diary`, and `/api/web-connection` validate Fennel sessions independently of the Sites service-access header. D1 stores hashed authorization codes and sessions in `web_grants`. Ordinary meal and goal records are isolated by owner in `diary_records`. Workbook pairing keys are encrypted before storage in `sheet_connections`.
