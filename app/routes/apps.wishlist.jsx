import { json } from "@remix-run/node"; // ✅ ADD THIS LINE
import { authenticate, sessionStorage } from "../shopify.server.js";

export async function loader({ request }) {
  try {
    const { cors, session } = await authenticate.public.appProxy(request);
    
    const url = new URL(request.url);
    const customerId = url.searchParams.get("logged_in_customer_id");
    const fetchProducts = url.searchParams.get("products");
    
    console.log("📥 Loader - Customer ID:", customerId);
    
    // Fetch product details by IDs (for both logged-in and guest users)
    if (fetchProducts) {
      try {
        const productIds = fetchProducts.split(',');
        const productGids = productIds.map(id => `gid://shopify/Product/${id}`);
        
        const offlineSessionId = `offline_${session.shop}`;
        const offlineSession = await sessionStorage.loadSession(offlineSessionId);
        
        if (offlineSession?.accessToken) {
          const shopDomain = session.shop;
          const accessToken = offlineSession.accessToken;
          
          const detailsResponse = await fetch(`https://${shopDomain}/admin/api/2025-01/graphql.json`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Shopify-Access-Token": accessToken,
            },
            body: JSON.stringify({
              query: `
                query GetProducts($ids: [ID!]!) {
                  nodes(ids: $ids) {
                    ... on Product {
                      id
                      title
                      handle
                      featuredImage {
                        url
                      }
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
          
          return json( // ✅ CHANGED from Response.json
            { success: true, products: products },
            { headers: cors }
          );
        }
      } catch (err) {
        console.error("Error fetching products:", err);
      }
      
      return json( // ✅ CHANGED from Response.json
        { success: false, products: [] },
        { headers: cors }
      );
    }
    
    // Fetch wishlist GIDs for logged-in users
    let products = [];
    
    if (customerId) {
      const customerGid = `gid://shopify/Customer/${customerId}`;
      const offlineSessionId = `offline_${session.shop}`;
      const offlineSession = await sessionStorage.loadSession(offlineSessionId);
      
      if (offlineSession?.accessToken) {
        const shopDomain = session.shop;
        const accessToken = offlineSession.accessToken;
        
        const wishlistResponse = await fetch(`https://${shopDomain}/admin/api/2025-01/graphql.json`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Shopify-Access-Token": accessToken,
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
        console.log("📤 Loader - Wishlist GIDs:", products);
      }
    }
    
    return json( // ✅ CHANGED from Response.json
      { success: true, products: products },
      { headers: cors }
    );
    
  } catch (error) {
    console.error("Loader error:", error);
    return json({ success: false, products: [] }, { headers: cors }); // ✅ CHANGED from Response.json
  }
}

export async function action({ request }) {
  try {
    console.log("=== WISHLIST ACTION ===");
    const { cors, session } = await authenticate.public.appProxy(request);
    const corsHeaders = cors;
    const url = new URL(request.url);
    const customerId = url.searchParams.get("logged_in_customer_id");
    console.log("Customer ID:", customerId);
    
    const payload = await request.json();
    const { method, productId, localWishlist } = payload;
    
    // Guest user - return success (handled by localStorage on frontend)
    if (!customerId) {
      console.log("👤 Guest user - using localStorage");
      return json({ // ✅ CHANGED from Response.json
        success: true, 
        useLocalStorage: true,
        message: "Wishlist saved locally" 
      }, { status: 200, headers: corsHeaders });
    }
    
    const customerGid = `gid://shopify/Customer/${customerId}`;
    
    if (method === "toggle") {
      const gid = `gid://shopify/Product/${productId}`;
      const offlineSessionId = `offline_${session.shop}`;
      const offlineSession = await sessionStorage.loadSession(offlineSessionId);
      
      if (!offlineSession?.accessToken) {
        return json({ success: false, message: "Session error" }, { status: 500, headers: corsHeaders }); // ✅ CHANGED from Response.json
      }
      
      const shopDomain = session.shop;
      const accessToken = offlineSession.accessToken;
      
      // Get current wishlist
      const getResponse = await fetch(`https://${shopDomain}/admin/api/2025-01/graphql.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": accessToken },
        body: JSON.stringify({ 
          query: `query GetWishlist($id: ID!) { customer(id: $id) { metafield(namespace: "$app:wishlist", key: "products") { value } } }`, 
          variables: { id: customerGid } 
        })
      });
      
      const getData = await getResponse.json();
      const currentValue = getData?.data?.customer?.metafield?.value;
      let currentWishlist = currentValue ? JSON.parse(currentValue) : [];
      
      // Merge with localStorage wishlist if provided (user just logged in)
      if (localWishlist && Array.isArray(localWishlist)) {
        console.log("🔄 Merging localStorage wishlist:", localWishlist);
        const localGids = localWishlist.map(id => `gid://shopify/Product/${id}`);
        currentWishlist = [...new Set([...currentWishlist, ...localGids])];
      }
      
      // Toggle product
      const inList = currentWishlist.includes(gid);
      const updated = inList ? currentWishlist.filter(id => id !== gid) : [...currentWishlist, gid];
      console.log(inList ? "🗑️ Removed" : "❤️ Added");
      
      // Save to Shopify
      const updateResponse = await fetch(`https://${shopDomain}/admin/api/2025-01/graphql.json`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": accessToken },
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
        return json({ success: false, message: errors[0].message }, { status: 400, headers: corsHeaders }); // ✅ CHANGED from Response.json
      }
      
      console.log("🎉 SUCCESS!");
      return json({ // ✅ CHANGED from Response.json
        success: true, 
        products: updated, 
        inWishlist: !inList, 
        productId: productId 
      }, { headers: corsHeaders });
    }
    
    return json({ success: false, message: "Invalid method" }, { status: 400, headers: corsHeaders }); // ✅ CHANGED from Response.json
    
  } catch (error) {
    console.error("❌ ERROR:", error.message);
    return json({ success: false, message: error.message }, { status: 500 }); // ✅ CHANGED from Response.json
  }
}

export const meta = () => [];
