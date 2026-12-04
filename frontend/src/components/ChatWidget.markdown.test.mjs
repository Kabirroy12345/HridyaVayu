import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const SAFE_LINK_PROTOCOLS = ['http:', 'https:', 'mailto:'];

function isSafeHref(href) {
  if (!href || typeof href !== 'string') return false;
  if (href.startsWith('/') || href.startsWith('#')) return true;
  try {
    const url = new URL(href, 'https://localhost');
    return SAFE_LINK_PROTOCOLS.includes(url.protocol);
  } catch {
    return false;
  }
}

const MARKDOWN_COMPONENTS = {
  a: ({ href, children, node: _node, ...props }) => {
    if (!isSafeHref(href)) {
      return React.createElement('span', null, children);
    }
    return React.createElement(
      'a',
      { href, target: '_blank', rel: 'noopener noreferrer', ...props },
      children
    );
  },
};

test('renders headings, bold text, paragraphs, nested lists, and safe links', () => {
  const sampleMarkdown = [
    '## Common Asthma Triggers',
    '',
    'Here are key triggers to monitor:',
    '',
    '* **Air Pollution:** Outdoor pollutants and `PM2.5`.',
    '  * Traffic exhaust',
    '  * Wildfire smoke',
    '* **Allergens:** Pollen and dust mites.',
    '',
    'Read more at [WHO Asthma](https://www.who.int) or [Unsafe](javascript:alert(1)).',
  ].join('\n');

  const html = renderToStaticMarkup(
    React.createElement(
      ReactMarkdown,
      { remarkPlugins: [remarkGfm], components: MARKDOWN_COMPONENTS },
      sampleMarkdown
    )
  );

  assert.match(html, /<h2>Common Asthma Triggers<\/h2>/);
  assert.match(html, /<p>Here are key triggers to monitor:<\/p>/);
  assert.match(html, /<strong>Air Pollution:<\/strong>/);
  assert.match(html, /<code>PM2\.5<\/code>/);
  assert.match(html, /<ul>[\s\S]*<ul>[\s\S]*<li>Traffic exhaust<\/li>/);
  assert.match(html, /<a href="https:\/\/www\.who\.int" target="_blank" rel="noopener noreferrer">WHO Asthma<\/a>/);
  assert.doesNotMatch(html, /javascript:alert/);
  assert.match(html, /<span>Unsafe<\/span>/);
});
