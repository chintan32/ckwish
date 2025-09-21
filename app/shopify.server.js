// app/shopify.server.js
import "@shopify/shopify-app-remix/adapters/node";
import {
  ApiVersion,
  AppDistribution,
  shopifyApp,
  DeliveryMethod,
} from "@shopify/shopify-app-remix/server";
import { PrismaSessionStorage } from "@shopify/shopify-app-session-storage-prisma";
import prisma from "./db.server";

const shopify = shopifyApp({
  apiKey: process.env.SHOPIFY_API_KEY,
  apiSecretKey: process.env.SHOPIFY_API_SECRET || "",
  apiVersion: ApiVersion.January25,
  scopes: process.env.SCOPES?.split(","),
  appUrl: process.env.SHOPIFY_APP_URL || "",
  authPathPrefix: "/auth",
  sessionStorage: new PrismaSessionStorage(prisma),
  distribution: AppDistribution.AppStore,
  future: {
    unstable_newEmbeddedAuthStrategy: true,
    removeRest: true,
  },
  ...(process.env.SHOP_CUSTOM_DOMAIN
    ? { customShopDomains: [process.env.SHOP_CUSTOM_DOMAIN] }
    : {}),
  webhooks: {
    CUSTOMERS_CREATE: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/app/webhooks/customers-create",
    },
  },
  hooks: {
    afterAuth: async ({ admin, session }) => {
      try {
        await shopify.registerWebhooks({ session });
      } catch (e) {
        console.error("registerWebhooks failed:", e);
      }

      const mutation = `
        mutation EnsureWishlistDef($def: MetafieldDefinitionInput!) {
          metafieldDefinitionCreate(definition: $def) {
            createdDefinition { id }
            userErrors { field message code }
          }
        }
      `;
      const variables = {
        def: {
          name: "Wishlist products",
          namespace: "$app:wishlist",
          key: "products",
          ownerType: "CUSTOMER",
          type: "list.product_reference",
          access: { admin: "MERCHANT_READ_WRITE", storefront: "PUBLIC_READ" },
          description: "List of product GIDs saved to wishlist",
        },
      };
      try {
        const resp = await admin.graphql(mutation, { variables });
        const data = await resp.json();
        const errs = data?.data?.metafieldDefinitionCreate?.userErrors || [];
        const nonDup = errs.filter((e) => e.code !== "ALREADY_EXISTS");
        if (nonDup.length) console.error("metafieldDefinitionCreate errors:", nonDup);
      } catch (e) {
        console.error("metafieldDefinitionCreate failed:", e);
      }
    },
  },
});

export default shopify;
export const apiVersion = ApiVersion.January25;
export const addDocumentResponseHeaders = shopify.addDocumentResponseHeaders;
export const authenticate = shopify.authenticate;
export const unauthenticated = shopify.unauthenticated;
export const login = shopify.login;
export const registerWebhooks = shopify.registerWebhooks;
export const sessionStorage = shopify.sessionStorage;
