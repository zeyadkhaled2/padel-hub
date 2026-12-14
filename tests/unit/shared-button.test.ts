import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button, buttonVariants } from '@/components/ui/button';

test('shared site action variants preserve their approved classes', () => {
  assert.equal(buttonVariants({ variant: 'primary', className: 'hero-cta' }), 'button primary hero-cta');
  assert.equal(buttonVariants({ variant: 'secondary' }), 'button secondary');
  assert.equal(buttonVariants({ variant: 'danger' }), 'button seller-danger-button');
  assert.equal(buttonVariants({ variant: 'whatsapp' }), 'button primary is-whatsapp');
  assert.equal(buttonVariants({ variant: 'secondary', size: 'icon' }), 'button secondary button-size-icon');
  assert.match(buttonVariants({ variant: 'tonal', size: 'sm' }), /bg-secondary/);
});

test('shared button is non-submitting by default and preserves explicit submit behavior', () => {
  const ordinary = renderToStaticMarkup(createElement(Button, null, 'Open'));
  assert.match(ordinary, /^<button[^>]*type="button"/);
  const submit = renderToStaticMarkup(createElement(Button, {
    type: 'submit',
    name: 'intent',
    value: 'save',
    disabled: true,
    variant: 'primary',
  }, 'Save'));
  assert.match(submit, /^<button[^>]*type="submit"/);
  assert.match(submit, /name="intent"/);
  assert.match(submit, /value="save"/);
  assert.match(submit, / disabled=""/);
});

test('Button asChild remains a single navigation link without a button type', () => {
  const link = renderToStaticMarkup(createElement(
    Button,
    { asChild: true, variant: 'secondary' },
    createElement('a', { href: '/plans', className: 'plans-back-btn', 'aria-label': 'Plans' }, 'View plans'),
  ));
  assert.match(link, /^<a /);
  assert.doesNotMatch(link, /<button|type=/);
  assert.match(link, /href="\/plans"/);
  assert.match(link, /aria-label="Plans"/);
  assert.match(link, /class="button secondary plans-back-btn"/);
});
