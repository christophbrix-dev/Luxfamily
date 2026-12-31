import { Redirect } from "expo-router";

import { useApp } from "@/src/contexts/AppContext";
import { webLoginFailed } from "@/src/utils/googleAuth";

export default function Index() {
  const { ready, user } = useApp();
  if (!ready) return null;
  // Back from Google without an account: the sign-in screen says so.
  if (!user || (user.guest && webLoginFailed())) return <Redirect href="/login" />;
  return <Redirect href="/(tabs)/home" />;
}
