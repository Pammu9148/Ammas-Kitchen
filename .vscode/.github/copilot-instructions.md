# Amma's Kitchen: rules for AI edits

This is a working Expo (React Native, TypeScript, Expo Router) app with a Supabase backend, used by real testers. Protect it.

- Never change: login and role logic (`src/profileContext.tsx`), push notification code (`src/notifications.ts`), `src/supabase.ts`, `src/theme.ts`, package versions, `eas.json`, or any existing Supabase function or policy.
- Never run `npm audit fix`, upgrade packages, or run npm, expo, eas or git commands. Tell me the commands to run.
- Do not put secrets, keys or private files in code.
- Keep the existing style: colours from `src/theme.ts`, `Alert` for errors, `useSafeAreaInsets`, KeyboardAvoidingView and ScrollView patterns used in `cook-home.tsx`.
- All database changes are done by me in Supabase. Do not write migrations or change SQL. Use only the tables, columns and functions I name.
- Make the smallest change that works. Do not refactor or rename working code. If something is unclear or not listed, ask first.īī