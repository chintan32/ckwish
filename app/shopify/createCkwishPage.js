import fetch from 'node-fetch';

async function createCkwishPage(shop, accessToken) {
  const pageData = {
    page: {
      title: "CKWish",
      body_html: `
        <div id="ckwish-list">
          <h2>My CKWish List</h2>
          <ul id="ckwish-products"></ul>
        </div>
        <script>
          document.addEventListener('DOMContentLoaded', function () {
            var products = JSON.parse(localStorage.getItem('ckwish_products') || '[]');
            var ul = document.getElementById('ckwish-products');
            if (ul) {
              ul.innerHTML = products.map(function(id) {
                return '<li>' + id + '</li>';
              }).join('');
            }
          });
        </script>
      `,
      handle: "ckwish"
    }
  };

  await fetch(`https://${shop}/admin/api/2023-10/pages.json`, {
    method: 'POST',
    headers: {
      'X-Shopify-Access-Token': accessToken,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(pageData)
  });
}

export default createCkwishPage;