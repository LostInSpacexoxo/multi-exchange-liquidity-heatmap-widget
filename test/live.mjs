import assert from 'node:assert/strict';
if (process.env.RUN_LIVE_TESTS !== '1') {
  console.error('Set RUN_LIVE_TESTS=1 to contact all ten public exchange APIs.');
  process.exit(1);
}
const { fetchSnapshot, analyze } = await import('../dist/index.js');
const { books } = await fetchSnapshot();
assert.equal(books.length, 10);
for (const book of books) {
  assert.equal(book.status, 'ok', book.exchange);
  const { buckets } = analyze([book]);
  assert.ok(buckets.some((x) => x.bid > 0) && buckets.some((x) => x.ask > 0), book.exchange);
  console.log(book.exchange, 'OK');
}
