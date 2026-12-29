import { Redirect } from "expo-router";

/** „Mai mult” no longer exists: its functions stand on Acasă. An old address to it opens Acasă. */
export default function MoreScreen() {
  return <Redirect href="/" />;
}
