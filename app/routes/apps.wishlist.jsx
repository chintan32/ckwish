import { json } from "@remix-run/node";
import { authenticate, sessionStorage } from "../shopify.server.js";

export async function loader({ request }) {
  let cors = { "Access-Control-Allow-Origin": "*" };
  
  try {
    const authResult = await authenticate.public.appProxy(request);
    cors = authResult.cors;
    const session = authResult.session;
    
    // ✅ Check if session exists
    if (!session || !session.shop) {
      console.error("❌ No valid session");
      return json({ success: false, products: [] }, { headers: cors });
    }
    
    const url = new URL(request.url);
    const customerId = url.searchParams.get("logged_in_customer_id");
    const fetchProducts = url.searchParams.get("products");
    
    console.log("📥 Shop:", session.shop, "Customer:", customerId);
    
    // Fetch product details by IDs
    if (fetchProducts) {
      try {
        const productIds = fetchProducts.split(',').filter(id => id);
        if (productIds.length === 0) {
          return json({ success: true, products: [] }, { headers: cors });
        }
        
        const productGids = productIds.map(id => `gid://shopify/Product/${id}`);
        const offlineSessionId = `offline_${session.shop}`;
        const offlineSession = await sessionStorage.loadSession(offlineSessionId);
        
        if (!offlineSession?.accessToken) {
          console.error("❌ No offline session");
          return json({ success: false, products: [] }, { headers: cors });
        }
        
        const detailsResponse = await fetch(`https://${session.shop}/admin/api/2025-01/graphql.json`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Shopify-Access-Token": offlineSession.accessToken,
          },
          body: JSON.stringify({
            query: `
              query GetProducts($ids: [ID!]!) {
                nodes(ids: $ids) {
                  ... on Product {
                    id
                    title
                    handle
                    featuredImage { url }
                    priceRange {
                      minVariantPrice {
                        amount
                        currencyCode
                      }
                    }
                  }
                }
              }
            `,
            variables: { ids: productGids }
          })
        });
        
        const detailsData = await detailsResponse.json();
        const products = detailsData?.data?.nodes || [];
        
        console.log("📦 Products fetched:", products.length);
        return json({ success: true, products }, { headers: cors });
        
      } catch (err) {
        console.error("Error fetching products:", err);
        return json({ success: false, products: [] }, { headers: cors });
      }
    }
    
    // Fetch wishlist GIDs
    let products = [];
    
    if (customerId) {
      try {
        const customerGid = `gid://shopify/Customer/${customerId}`;
        const offlineSessionId = `offline_${session.shop}`;
        const offlineSession = await sessionStorage.loadSession(offlineSessionId);
        
        if (offlineSession?.accessToken) {
          const wishlistResponse = await fetch(`https://${session.shop}/admin/api/2025-01/graphql.json`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Shopify-Access-Token": offlineSession.accessToken,
            },
            body: JSON.stringify({
              query: `
                query GetWishlist($id: ID!) {
                  customer(id: $id) {
                    metafield(namespace: "$app:wishlist", key: "products") {
                      value
                    }
                  }
                }
              `,
              variables: { id: customerGid }
            })
          });
          
          const wishlistData = await wishlistResponse.json();
          const currentValue = wishlistData?.data?.customer?.metafield?.value;
          products = currentValue ? JSON.parse(currentValue) : [];
          console.log("📤 Wishlist GIDs:", products.length);
        }
      } catch (err) {
        console.error("Error fetching wishlist:", err);
      }
    }
    
    return json({ success: true, products }, { headers: cors });
    
  } catch (error) {
    console.error("❌ Loader Error:", error);
    return json({ success: false, products: [] }, { headers: cors });
  }
}

export async function action({ request }) {
  let cors = { "Access-Control-Allow-Origin": "*" };
  
  try {
    const authResult = await authenticate.public.appProxy(request);
    cors = authResult.cors;
    const session = authResult.session;
    
    // ✅ Check if session exists
    if (!session || !session.shop) {
      console.error("❌ No valid session");
      return json({ success: false, error: "No session" }, { headers: cors });
    }
    
    console.log("=== WISHLIST ACTION ===");
    const url = new URL(request.url);
    const customerId = url.searchParams.get("logged_in_customer_id");
    
    const payload = await request.json();
    const { method, productId, localWishlist } = payload;
    
    console.log("Customer ID:", customerId);
    
    if (!customerId) {
      console.log("👤 Guest user");
      return json({ success: true, useLocalStorage: true }, { headers: cors });
    }
    
    const customerGid = `gid://shopify/Customer/${customerId}`;
    
    if (method === "toggle") {
      const gid = `gid://shopify/Product/${productId}`;
      const offlineSessionId = `offline_${session.shop}`;
      const offlineSession = await sessionStorage.loadSession(offlineSessionId);
      
      if (!offlineSession?.accessToken) {
        return json({ success: false, message: "Session error" }, { status: 500, headers: cors });
      }
      
      const getResponse = await fetch(`https://${session.shop}/admin/api/2025-01/graphql.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": offlineSession.accessToken },
        body: JSON.stringify({ 
          query: `query GetWishlist($id: ID!) { customer(id: $id) { metafield(namespace: "$app:wishlist", key: "products") { value } } }`, 
          variables: { id: customerGid } 
        })
      });
      
      const getData = await getResponse.json();
      const currentValue = getData?.data?.customer?.metafield?.value;
      let currentWishlist = currentValue ? JSON.parse(currentValue) : [];
      
      if (localWishlist && Array.isArray(localWishlist)) {
        console.log("🔄 Merging localStorage wishlist:", localWishlist);
        const localGids = localWishlist.map(id => `gid://shopify/Product/${id}`);
        currentWishlist = [...new Set([...currentWishlist, ...localGids])];
      }
      
      const inList = currentWishlist.includes(gid);
      const updated = inList ? currentWishlist.filter(id => id !== gid) : [...currentWishlist, gid];
      console.log(inList ? "🗑️ Removed" : "❤️ Added");
      
      const updateResponse = await fetch(`https://${session.shop}/admin/api/2025-01/graphql.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": offlineSession.accessToken },
        body: JSON.stringify({ 
          query: `mutation UpdateWishlist($metafields: [MetafieldsSetInput!]!) { metafieldsSet(metafields: $metafields) { metafields { id value } userErrors { field message } } }`, 
          variables: { 
            metafields: [{
              ownerId: customerGid,
              namespace: "$app:wishlist",
              key: "products",
              type: "list.product_reference",
              value: JSON.stringify(updated)
            }]
          }
        })
      });
      
      const updateData = await updateResponse.json();
      const errors = updateData?.data?.metafieldsSet?.userErrors || [];
      
      if (errors.length > 0) {
        console.error("❌ Errors:", errors);
        return json({ success: false, message: errors[0].message }, { status: 400, headers: cors });
      }
      
      console.log("🎉 SUCCESS!");
      return json({ success: true, products: updated, inWishlist: !inList, productId }, { headers: cors });
    }
    
    return json({ success: false, message: "Invalid method" }, { status: 400, headers: cors });
    
  } catch (error) {
    console.error("❌ Action Error:", error);
    return json({ success: false, error: error.message }, { headers: cors });
  }
}

export const meta = () => [];
