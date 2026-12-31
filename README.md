# SICH typing competition: setup

1. Create a free project at supabase.com.
2. SQL Editor: run all of `setup.sql`.
3. Authentication > Sign In / Providers > Email: turn **Confirm email** off.
4. Paste the project URL and publishable key into `config.js`.
5. Open `index.html`, register your own account, then run in the SQL Editor:
   `update profiles set is_admin = true, approved = true where username = 'YOUR_USERNAME';`
6. Put the official logo here as `logo.png`.
7. Upload this folder to Netlify (app.netlify.com/drop).

If registration says the email is invalid, change `EMAIL_DOMAIN` in `config.js`.

Forgotten password (SQL Editor):
`update auth.users set encrypted_password = crypt('TempPass123', gen_salt('bf')) where email = 'username@sich.invalid';`

Limits: the server calculates speed and score, but accuracy and consistency come from the browser,
so a skilled cheater could fake them. Supervise the competition.
