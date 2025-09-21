import { authenticate, registerWebhooks } from "../shopify.server";
import createCkwishPage from "../shopify/createCkwishPage";

export const loader = async ({ request }) => {
  const { session, admin } = await authenticate.admin(request);

  // 1. Create the CKWish page after successful authentication
  await createCkwishPage(session.shop, session.accessToken);

  // 2. Register webhooks (CUSTOMERS_CREATE → wishlist metafield)
  await registerWebhooks({ session });

  // 3. Ensure metafield definition exists (only runs once per store)
  await admin.graphql(
    `#graphql
      mutation {
        metafieldDefinitionCreate(definition: {
          access: { customerAccount: READ_WRITE, admin: MERCHANT_READ }
          key: "wishlist"
          name: "Customer wishlist"
          namespace: "$app:wishlist"
          ownerType: CUSTOMER
          type: "list.product_reference"
        }) {
          createdDefinition { id name }
          userErrors { field message }
        }
      }
    `
  );

  // 4. Backfill ALL existing customers with empty wishlist if missing
  let hasNextPage = true;
  let cursor = null;

  while (hasNextPage) {
    const response = await admin.graphql(
      `#graphql
        query GetCustomers($cursor: String) {
          customers(first: 50, after: $cursor) {
            edges {
              cursor
              node {
                id
                metafield(namespace: "$app:wishlist", key: "wishlist") {
                  id
                }
              }
            }
            pageInfo { hasNextPage }
          }
        }`,
      { variables: { cursor } }
    );

    const data = await response.json();
    const customers = data.data.customers.edges;

    for (const edge of customers) {
      const customer = edge.node;

      if (!customer.metafield) {
        await admin.graphql(
          `#graphql
            mutation InitWishlist($customerId: ID!) {
              metafieldsSet(metafields: [
                {
                  namespace: "$app:wishlist"
                  key: "wishlist"
                  type: "list.product_reference"
                  value: "[]"
                  ownerId: $customerId
                }
              ]) {
                userErrors { field message }
              }
            }`,
          { variables: { customerId: customer.id } }
        );
      }
    }

    hasNextPage = data.data.customers.pageInfo.hasNextPage;
    cursor = customers.length ? customers[customers.length - 1].cursor : null;
  }

  return redirect("/app");
};
