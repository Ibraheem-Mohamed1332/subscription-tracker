import { useLocalSearchParams } from "expo-router";
import { PlaceholderScreen } from "../../../shared/components/placeholder-screen";

export default function SubscriptionDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <PlaceholderScreen
      message={`Subscription ${id ?? ""} details will appear here.`}
      title="Subscription"
    />
  );
}
