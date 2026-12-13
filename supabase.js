/* Canteen Notes — Supabase connection.
   Paste your own two values below (Supabase dashboard → Project Settings → API). */
(function () {
  var SUPABASE_URL = 'https://ejbhpbojnuwlbqzftluj.supabase.co';
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVqYmhwYm9qbnV3bGJxemZ0bHVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxMzcxNTcsImV4cCI6MjExMjcxMzE1N30.QN2N0t9c03AIIfSOgnMSAAJ9m_8ODJeUNzKnK2O26xQ';

  var ready = window.supabase && SUPABASE_URL.indexOf('YOUR-PROJECT-ID') === -1 && SUPABASE_ANON_KEY.indexOf('YOUR-ANON') === -1;
  window.sb = ready ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true }
  }) : null;
})();
