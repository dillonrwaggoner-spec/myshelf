// Where to get each API key, and what to put on each service's sign-up form.
// Used by Manage → Settings → API keys (a "Get a key" link under each service) and by the /help/api-keys/ page.
// Keys match the group ids in server/apikeys.js.
//
// Screenshots: put an image in public/help/ and list it under `shots` ({ src: '/help/tmdb-form.png', alt, caption }).
// The help page shows any that are listed.

export const KEY_HELP = {
  github: {
    title: 'GitHub token (for updates)',
    why: 'Lets your site install new versions of MyShelf by itself, or with one click. It only gets access to your own copy of MyShelf.',
    get: { href: 'https://github.com/settings/personal-access-tokens/new', label: 'github.com → New fine-grained token' },
    before: [],
    form: [
      ['Token name', '<code>MyShelf updates</code> (any name works)'],
      ['Description', 'Leave it blank.'],
      ['Resource owner', 'Your own account.'],
      ['Expiration', '<strong>No expiration</strong>, so you never have to make a new one. (If you pick a date, updates stop on that day until you paste a new token.)'],
      ['Repository access', '<strong>Only select repositories</strong>, then pick <code>YOUR-USERNAME/myshelf</code>.'],
      ['Permissions', 'Open <strong>Repository permissions</strong>, find <strong>Contents</strong> and set it to <strong>Read and write</strong>, then find <strong>Workflows</strong> and set it to <strong>Read and write</strong> too. (Workflows lets updates bring in changes to MyShelf’s automatic checks. Without it, GitHub turns down any update that includes one.) GitHub adds <em>Metadata: Read-only</em> by itself. Leave everything else as it is.'],
    ],
    after: [
      'Click <strong>Generate token</strong> and copy it. It starts with <code>github_pat_</code>. GitHub only shows it once.',
      'Paste it into <strong>Updates from GitHub</strong> and click <strong>Save</strong>. It should say <em>GitHub accepted your token</em>.',
    ],
  },
  tmdb: {
    title: 'Movies & TV: TMDB',
    why: 'Free. Needed to search for movies and TV shows.',
    get: { href: 'https://www.themoviedb.org/settings/api', label: 'themoviedb.org → Settings → API' },
    before: [
      'Make a free account at <a href="https://www.themoviedb.org/signup" target="_blank" rel="noopener">themoviedb.org/signup</a> and confirm your email.',
      'Open <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener">Settings → API</a>, click the link to request an API key, choose <strong>Developer</strong>, and accept the terms.',
    ],
    form: [
      ['Type of Use', '<strong>Website</strong> (MyShelf is a website you run for yourself). If <em>Personal</em> is offered, that works too.'],
      ['Application Name', '<code>MyShelf</code>'],
      ['Application URL', 'Your site’s address, for example <code>https://myshelf.your-name.workers.dev</code>.'],
      ['Application Summary', 'Something like: <em>A personal media journal I host for myself. It looks up movie and TV details and posters for my own shelf. Not commercial.</em>'],
      ['Your name, email, phone and address', 'Your own details. TMDB asks everyone for these; they aren’t shown anywhere.'],
    ],
    after: [
      'Click <strong>Submit</strong>. Personal keys are usually approved straight away.',
      'Back on <strong>Settings → API</strong>, copy the <strong>API Read Access Token</strong> (the <em>long</em> one, not the shorter <em>API Key</em>).',
      'Paste it into <strong>Movies &amp; TV (TMDB)</strong> and click <strong>Save</strong>.',
    ],
  },
  igdb: {
    title: 'Video games: IGDB (through Twitch)',
    why: 'Free. IGDB is owned by Twitch, so you sign in with a Twitch account. Needed to search for video games.',
    get: { href: 'https://dev.twitch.tv/console/apps/create', label: 'dev.twitch.tv → Register your application' },
    before: [
      'Make a free <a href="https://www.twitch.tv/signup" target="_blank" rel="noopener">Twitch account</a> if you don’t have one.',
      'Turn on two-factor authentication in <a href="https://www.twitch.tv/settings/security" target="_blank" rel="noopener">Twitch → Settings → Security</a>. Twitch won’t let you register an app without it.',
      'Open <a href="https://dev.twitch.tv/console/apps/create" target="_blank" rel="noopener">dev.twitch.tv/console/apps/create</a> and sign in with Twitch.',
    ],
    form: [
      ['Name', 'Anything unique, for example <code>MyShelf-yourname</code>. It must not be taken already and can’t contain the word “Twitch”.'],
      ['OAuth Redirect URLs', '<code>http://localhost</code> (required, but MyShelf doesn’t use it). Click <strong>Add</strong>.'],
      ['Category', '<strong>Application Integration</strong>'],
      ['Client Type', '<strong>Confidential</strong>'],
    ],
    after: [
      'Tick the box to show you’re not a robot if asked, and click <strong>Create</strong>.',
      'Click <strong>Manage</strong> next to your new app. Copy the <strong>Client ID</strong>.',
      'Click <strong>New Secret</strong> and copy the <strong>Client Secret</strong>. Twitch only shows it once.',
      'Paste both into <strong>Video games (IGDB)</strong> and click <strong>Save</strong>.',
    ],
  },
  bgg: {
    title: 'Board games: BoardGameGeek',
    why: 'Free for personal use. Needed to search for board games. BoardGameGeek checks each request by hand, so approval can take a few days.',
    get: { href: 'https://boardgamegeek.com/applications', label: 'boardgamegeek.com → Applications' },
    before: [
      'Make a free account at <a href="https://boardgamegeek.com/join" target="_blank" rel="noopener">boardgamegeek.com</a> and sign in.',
      'Open <a href="https://boardgamegeek.com/applications" target="_blank" rel="noopener">boardgamegeek.com/applications</a> and register a new application.',
    ],
    form: [
      ['Name', '<code>MyShelf</code> (adding your name, like <code>MyShelf (Sam)</code>, helps them tell requests apart).'],
      ['License / type of use', '<strong>Non-commercial</strong>. You don’t charge anyone or show ads.'],
      ['Description', 'Something like: <em>A personal media journal I host for myself. It looks up board game details and box art for games I own and play, a few times a day at most, and shows “Powered by BGG”.</em>'],
      ['Website / URL', 'Your site’s address, if it asks.'],
      ['Anything else', 'Answer honestly for one person’s personal site. If you’re unsure about a question, “personal use, low traffic” covers most of them.'],
    ],
    after: [
      'Submit it and wait for the approval email (it can take a few days).',
      'Once approved, open your application on the same page and create a <strong>token</strong>.',
      'Paste it into <strong>Board games (BoardGameGeek)</strong> and click <strong>Save</strong>.',
    ],
  },
  spotify: {
    title: 'Music: Spotify (optional)',
    why: 'Music search works without it (through MusicBrainz). Spotify adds better covers, public playlists, and pasting Spotify links. Spotify only lets Premium accounts make apps.',
    get: { href: 'https://developer.spotify.com/dashboard/create', label: 'developer.spotify.com → Create app' },
    before: [
      'Sign in at <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">developer.spotify.com/dashboard</a> with your Spotify Premium account and accept the developer terms if asked.',
      'Click <strong>Create app</strong>.',
    ],
    form: [
      ['App name', '<code>MyShelf</code>'],
      ['App description', 'Something like: <em>Personal media journal. Looks up albums and cover art for my own shelf.</em>'],
      ['Website', 'Your site’s address (optional).'],
      ['Redirect URIs', '<code>http://127.0.0.1:8788/callback</code> and click <strong>Add</strong>. It’s required but MyShelf doesn’t use it.'],
      ['Which API/SDKs are you planning to use?', 'Tick <strong>Web API</strong> only.'],
      ['Terms', 'Tick the box to agree to Spotify’s Developer Terms.'],
    ],
    after: [
      'Click <strong>Save</strong>, then open <strong>Settings</strong> on your new app.',
      'Copy the <strong>Client ID</strong>, then click <strong>View client secret</strong> and copy the <strong>Client Secret</strong>.',
      'Paste both into <strong>Music (Spotify)</strong> and click <strong>Save</strong>.',
    ],
  },
  googlebooks: {
    title: 'Books and YouTube: Google (optional)',
    why: 'Books work without a key, and pasting YouTube links works without one. A Google key gives book searches more results and lets you search YouTube by name. One key does both.',
    get: { href: 'https://console.cloud.google.com/apis/credentials', label: 'Google Cloud → Credentials' },
    before: [
      'Open <a href="https://console.cloud.google.com/" target="_blank" rel="noopener">console.cloud.google.com</a>, sign in with any Google account and accept the terms. You don’t need to add a credit card or start a free trial.',
      'If it asks you to pick or make a project, click <strong>New project</strong>, name it <code>MyShelf</code>, and click <strong>Create</strong>.',
      'Switch on the <a href="https://console.cloud.google.com/apis/library/books.googleapis.com" target="_blank" rel="noopener">Books API</a> and the <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">YouTube Data API v3</a>: click <strong>Enable</strong> on each.',
      'Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">Credentials</a> → <strong>Create credentials</strong> → <strong>API key</strong>.',
    ],
    form: [
      ['Name', '<code>MyShelf</code> (any name works).'],
      ['Application restrictions', '<strong>None</strong>. Your site asks Google from its server, not from a web page, so website restrictions would block it.'],
      ['API restrictions', '<strong>Restrict key</strong>, then tick <strong>Books API</strong> and <strong>YouTube Data API v3</strong>. (Optional, but it means the key can’t be used for anything else.)'],
      ['If a wizard asks what data you’ll access', '<strong>Public data</strong>.'],
    ],
    after: [
      'Click <strong>Create</strong> (or <strong>Save</strong>) and copy the key. It starts with <code>AIza</code>.',
      'Paste it into <strong>Books (Google Books)</strong> and click <strong>Save</strong>. YouTube uses the same key, so leave <strong>YouTube search</strong> empty.',
    ],
  },
  youtube: {
    title: 'YouTube search (optional)',
    why: 'Only if you want a separate key for YouTube. Usually your Google Books key does both: see the Google section.',
    get: { href: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com', label: 'Google Cloud → YouTube Data API v3' },
    see: 'googlebooks',
  },
  contact: {
    title: 'Contact email (optional)',
    why: 'Open Library and MusicBrainz ask apps to include an email so they can reach you if something goes wrong. Nothing to sign up for: just type your email.',
  },
};

// The help page lists services in this order (YouTube and contact email are covered inside other sections).
export const HELP_ORDER = ['github', 'tmdb', 'igdb', 'bgg', 'spotify', 'googlebooks', 'contact'];

export const HELP_PATH = '/help/api-keys/';
