// // app/routes/app.init-wishlist.jsx
// import { authenticate } from "../shopify.server";

// export const loader = async ({ request }) => {
//   const { admin } = await authenticate.admin(request);

//   let cursor = null;
//   let hasNextPage = true;
//   let count = 0;

//   while (hasNextPage) {
//     const resp = await admin.graphql(`
//       {
//         customers(first: 50 ${cursor ? `, after: "${cursor}"` : ""}) {
//           edges {
//             node { id }
//             cursor
//           }
//           pageInfo { hasNextPage }
//         }
//       }
//     `);

//     const data = await resp.json();
//     const edges = data.data.customers.edges;

//     for (const c of edges) {
//       await admin.graphql(`
//         mutation {
//           customerUpdate(input: {
//             id: "${c.node.id}",
//             metafields: [
//               {
//                 namespace: "$app"
//                 key: "wishlist"
//                 type: "list.product_reference"
//                 value: "[]"
//               }
//             ]
//           }) {
//             userErrors { field message }
//           }
//         }
//       `);
//       count++;
//     }

//     hasNextPage = data.data.customers.pageInfo.hasNextPage;
//     cursor = edges.length ? edges[edges.length - 1].cursor : null;
//   }

//   return new Response(`✅ Wishlist metafields initialized for ${count} customers`);
// };
