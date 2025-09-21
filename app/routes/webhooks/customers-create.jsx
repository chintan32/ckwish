// app/routes/app.webhooks.customers-create.jsx
import { authenticate } from "../../shopify.server";

export const action = async ({ request }) => {
  const { payload, admin } = await authenticate.webhook(request);

  const customerGid = `gid://shopify/Customer/${payload.id}`;

  const mutation = `
    mutation SeedWishlist($metafields: [MetafieldsSetInput!]!] ) {
      metafieldsSet(metafields: $metafields) {
        metafields { id }
        userErrors { field message code }
      }
    }
  `;
  const variables = {
    metafields: [
      {
        ownerId: customerGid,
        namespace: "$app:wishlist",
        key: "products",
        type: "list.product_reference",
        value: "[]",
      },
    ],
  };

  if (!admin) return new Response("admin missing", { status: 202 });

  const resp = await admin.graphql(mutation, { variables });
  const data = await resp.json();
  const errs = data?.data?.metafieldsSet?.userErrors || [];
  if (errs.length) return new Response("error", { status: 500 });
  return new Response("OK");
};

export const loader = () => new Response("Not found", { status: 404 });
