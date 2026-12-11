import type { PropsWithChildren } from "react";

export function ClerkProvider({ children }: PropsWithChildren) {
  return <>{children}</>;
}

export function publishableKeyFromHost() {
  return "pk_test_local_ui";
}

export function useAuth() {
  return { isLoaded: true, isSignedIn: true };
}

export function useClerk() {
  return {
    signOut: async () => undefined,
    addListener: () => () => undefined,
  };
}

export function SignIn() {
  return <div data-testid="test-clerk-sign-in"/>;
}

export function SignUp() {
  return <div data-testid="test-clerk-sign-up"/>;
}
