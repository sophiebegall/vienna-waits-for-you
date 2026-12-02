// Supabase connection for this site.
//
// Both values are meant to be public: the publishable key only grants what the
// row-level security policies in schema.sql allow. Anyone with the site URL can
// read and add entries, which is the point here — but it does mean don't put
// anything in this list you'd mind a stranger reading.
//
// Never put the `service_role` / secret key in this file. It bypasses every
// access rule, and this file is served to every visitor.

window.VIENNA_CONFIG = {
  supabaseUrl: "https://dhifzkhtldkvsymnjwds.supabase.co",
  supabaseAnonKey: "sb_publishable_o2FTWO0SSH-dG7WLwg-ZNw_AM-e6mGz",
};
