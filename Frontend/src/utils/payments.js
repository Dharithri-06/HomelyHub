// Loads the Razorpay checkout script only when it is needed.
// In simulated mode (no gateway keys on the server) nothing is
// loaded and the Payment page shows the clearly labelled test
// checkout instead.

const SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

export const loadRazorpayScript = () =>
  new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if (window.Razorpay) return resolve(true);

    const existing = document.querySelector(`script[src="${SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener("error", () => resolve(false));
      return undefined;
    }

    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
    return undefined;
  });

export const openRazorpayCheckout = async ({ order, user, onSuccess, onFailure }) => {
  const loaded = await loadRazorpayScript();
  if (!loaded) {
    onFailure?.("Could not load the payment gateway. Check your connection.");
    return false;
  }

  return new Promise((resolve) => {
    const instance = new window.Razorpay({
      key: order.keyId,
      amount: order.amountInPaise,
      currency: order.currency || "INR",
      name: "HomelyHub",
      description: `${order.propertyName} · ${order.nights} night(s)`,
      order_id: order.orderId,
      prefill: {
        name: user?.name || "",
        email: user?.email || "",
        contact: user?.phoneNumber || "",
      },
      theme: { color: "#0e8b53" },
      handler: (response) => {
        onSuccess?.({
          bookingId: order.bookingId,
          orderId: response.razorpay_order_id,
          razorpayPaymentId: response.razorpay_payment_id,
          razorpaySignature: response.razorpay_signature,
        });
        resolve(true);
      },
      modal: {
        ondismiss: () => {
          onFailure?.("Payment was cancelled. Your dates are held for 15 minutes.");
          resolve(false);
        },
      },
    });

    instance.on("payment.failed", (response) => {
      onFailure?.(response?.error?.description || "Payment failed");
    });

    instance.open();
  });
};
