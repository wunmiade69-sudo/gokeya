import { page } from './_shared/ssr.js';
import { helpPageMarkup } from '../help-page.js';

export function onRequestGet({ request }) {
  const url = new URL(request.url);
  return page({
    title: 'Help & guides | GOKEYA',
    description: 'Practical help with GOKEYA orders, payments, account access and joining the right workspace.',
    canonical: `${url.origin}/help`,
    body: helpPageMarkup({ topic: url.searchParams.get('topic') || '' }),
  });
}
