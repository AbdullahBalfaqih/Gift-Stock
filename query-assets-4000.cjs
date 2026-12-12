const http = require('http');

http.get('http://127.0.0.1:4000/api/assets', (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    try {
      const parsed = JSON.parse(data);
      console.log('Total assets:', parsed.length);
      console.log('Sample symbols:', parsed.slice(0, 10).map(x => ({ id: x.id, symbol: x.symbol, name: x.name, giftable: x.giftable })));
    } catch(e) {
      console.log('Err:', e.message);
    }
  });
}).on('error', err => {
  console.log('Request err:', err.message);
});
