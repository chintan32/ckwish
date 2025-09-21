// app/routes/webhooks.customers-create.jsx
import shopify from "../shopify.server";

export const action = async ({ request }) => {
  const { topic, shop, session, payload } = await shopify.authenticate.webhook(request);

  if (topic === "CUSTOMERS_CREATE") {
    const { admin } = await shopify.authenticate.admin(request, session);

    await admin.graphql(`
      mutation {
        customerUpdate(input: {
          id: "gid://shopify/Customer/${payload.id}"
          metafields: [
            {
              namespace: "$app"
              key: "wishlist"
              type: "list.product_reference"
              value: "[]"
            }
          ]
        }) {
          userErrors { field message }
        }
      }
    `);
  }

  return new Response("✅ Customer wishlist metafield created");
};
