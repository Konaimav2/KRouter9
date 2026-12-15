import { OPENCODE_CONFIG } from "../constants/oauth.js";
import {
  pollOpenCodeProviderToken,
  startOpenCodeDeviceFlow,
} from "../opencodeDevice.js";

// OpenCode Console — device-code login against opencode.ai/console/auth/device/*.
const opencode = {
  config: OPENCODE_CONFIG,
  flowType: "device_code",
  requestDeviceCode: async () => {
    const flow = await startOpenCodeDeviceFlow();
    return {
      device_code: flow.state,
      user_code: flow.user_code,
      verification_uri: flow.authorize_url,
      verification_uri_complete: flow.authorize_url,
      authorize_url: flow.authorize_url,
      state: flow.state,
      expires_in: flow.expires_in,
      interval: flow.interval,
      codeVerifier: "",
    };
  },
  pollToken: async (config, deviceCode) => {
    // `deviceCode` from the modal is our server-side state token.
    return pollOpenCodeProviderToken(deviceCode);
  },
  mapTokens: (tokens) => ({
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token || null,
    expiresIn: tokens.expires_in,
    email: tokens.email || undefined,
    name: tokens.orgName || tokens.email || "OpenCode Account",
    providerSpecificData: {
      authMethod: "device",
      orgId: tokens.orgId || null,
      orgName: tokens.orgName || null,
      email: tokens.email || null,
    },
  }),
};

export default opencode;
