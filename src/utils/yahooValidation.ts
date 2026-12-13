const VALID_YAHOO_DOMAINS = new Set([
  'yahoo.com',
  'yahoo.ro',
  'yahoo.co.uk',
  'yahoo.fr',
  'yahoo.de',
  'yahoo.it',
  'yahoo.es',
  'yahoo.ca',
  'yahoo.com.au',
  'yahoo.com.br',
  'yahoo.co.in',
  'yahoo.co.jp',
  'yahoo.com.mx',
  'yahoo.com.ar',
  'yahoo.com.sg',
  'yahoo.com.tw',
  'yahoo.com.hk',
  'yahoo.se',
  'yahoo.dk',
  'yahoo.no',
  'yahoo.nl',
  'yahoo.be',
  'yahoo.ch',
  'yahoo.at',
  'yahoo.gr',
  'yahoo.pl',
  'yahoo.ie',
  'yahoo.pt',
  'yahoo.cz',
  'yahoo.hu',
  'ymail.com',
  'rocketmail.com',
  'myyahoo.com',
]);

export function normalizeYahooEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidYahooEmail(raw: string): boolean {
  const email = normalizeYahooEmail(raw);
  if (!email || email.length > 254 || email.includes('..')) {
    return false;
  }
  const match = /^([a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?)@([a-z0-9.-]+)$/.exec(email);
  if (!match) {
    return false;
  }
  const domain = match[2];
  return VALID_YAHOO_DOMAINS.has(domain);
}
