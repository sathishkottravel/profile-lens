export interface SampleProfile {
  name: string;
  description: string;
  url: string;
}

/**
 * Public profile pages offered under "Try a sample" on the welcome screen.
 * Each was readable through agent-api on 2026-12-10. LinkedIn is left out on purpose:
 * it blocks most automated reads (HTTP 999).
 */
export const SAMPLE_PROFILES: readonly SampleProfile[] = [
  { name: 'Guido van Rossum', description: 'Creator of Python · personal homepage', url: 'https://gvanrossum.github.io/' },
  { name: 'Linus Torvalds', description: 'Creator of Linux and Git · GitHub profile', url: 'https://github.com/torvalds' },
  { name: 'Andrej Karpathy', description: 'AI researcher · personal homepage', url: 'https://karpathy.ai/' },
  {
    name: 'Martin Fowler',
    description: 'Software design author · about page',
    url: 'https://martinfowler.com/aboutMe.html',
  },
  { name: 'Simon Willison', description: 'Creator of Datasette · about page', url: 'https://simonwillison.net/about/' },
];
