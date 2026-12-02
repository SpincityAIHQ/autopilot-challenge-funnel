type PaddleSdk = {
  Environment: { set: (environment: "sandbox") => void };
  Initialize: (options: { token: string }) => void;
  Checkout: {
    open: (options: {
      items: { priceId: string; quantity: number }[];
      settings: {
        displayMode: "overlay";
        successUrl: string;
        showAddDiscounts: boolean;
        variant: "one-page";
      };
    }) => void;
  };
};

let initialization: { token: string; pending: Promise<PaddleSdk> } | null = null;

/** Lovable Payments provides a public, mode-specific Paddle token. */
export function initializeAcademyPaddle(clientToken: string, testMode: boolean) {
  const prefix = testMode ? "test_" : "live_";
  if (!clientToken.startsWith(prefix)) {
    return Promise.reject(new Error("Checkout configuration did not match. Please reload."));
  }
  if (initialization) {
    return initialization.token === clientToken
      ? initialization.pending
      : Promise.reject(new Error("Checkout settings changed. Please reload."));
  }

  const pending = new Promise<PaddleSdk>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    script.async = true;
    script.onload = () => {
      const paddle = (window as Window & { Paddle?: PaddleSdk }).Paddle;
      try {
        if (!paddle) throw new Error("Checkout could not load. Please try again.");
        if (testMode) paddle.Environment.set("sandbox");
        paddle.Initialize({ token: clientToken });
        resolve(paddle);
      } catch (error) {
        script.remove();
        reject(error);
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("Checkout could not load. Please try again."));
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    initialization = null;
    throw error;
  });

  initialization = { token: clientToken, pending };
  return pending;
}
