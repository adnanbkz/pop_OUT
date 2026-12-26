// Where the leaderboard and the accounts live: a project of Supabase (see supabase/README.md). Without an
// address the extension has neither, shows nothing of them and never goes online.
//
// accounts: true once that project can send the e-mails with the codes. Until then there is no login to see.
//
// The key is the "publishable" one. It is made to be public: it only opens the doors of the
// database, and each of them asks who the person is. Never write a "secret" key here.
export const SERVER = { url: 'https://wtasnaiotifeiyqfpiji.supabase.co', key: 'sb_publishable_rqxjv_EdX2Gky5X2sWCkcQ_wLva9x4w', accounts: false };
