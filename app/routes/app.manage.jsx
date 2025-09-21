import {
  Page,
  LegacyCard,
  DataTable,
  Button,
  Icon,
} from "@shopify/polaris";
import { ViewIcon, DeleteIcon } from "@shopify/polaris-icons";
import React, { useEffect, useState } from "react";
import { useFetcher } from "@remix-run/react";
import { authenticate } from "../shopify.server";

// -------------------
// Loader (server-side)
// -------------------
export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  const response = await admin.graphql(
    `#graphql
    {
      customers(first: 10) {
        edges {
          node {
            id
            metafield(namespace: "wishlist", key: "products") {
              value
            }
          }
        }
      }
    }`
  );

  const data = await response.json();
  return { customers: data.data.customers.edges.map((edge) => edge.node) };
};

// -------------------
// Page Component
// -------------------
export default function ManageWishlist() {
  const fetcher = useFetcher();
  const [rows, setRows] = useState([]);

  useEffect(() => {
    if (fetcher.data?.customers) {
      const mapped = fetcher.data.customers.map((c, index) => {
        const customerId = c.id.replace("gid://shopify/Customer/", "");
        const wishlist = c.metafield?.value
          ? JSON.parse(c.metafield.value)
          : [];
        return [
          index + 1,
          customerId, // safe to show, no protected data
          wishlist.length, // count wishlist items
          <Button>
            <Icon source={ViewIcon} tone="base" />
          </Button>,
          <Button variant="primary" tone="critical">
            <Icon source={DeleteIcon} tone="base" />
          </Button>,
        ];
      });
      setRows(mapped);
    }
  }, [fetcher.data]);

  useEffect(() => {
    // Trigger load on mount
    fetcher.load("/app/manage");
  }, []);

  return (
    <Page title="Manage Wishlist">
      <LegacyCard>
        <DataTable
          columnContentTypes={[
            "numeric",
            "text",
            "numeric",
            "numeric",
            "numeric",
          ]}
          headings={["ID", "Customer ID", "Product Count", "View", "Delete"]}
          rows={rows}
          pagination={{
            hasNext: true,
            onNext: () => {}, // TODO: Add pagination logic later
          }}
        />
      </LegacyCard>
    </Page>
  );
}
