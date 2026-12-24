import { Tabs } from "expo-router";
import { StyleSheet, View, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "../../shared/theme";

type TabIconName = "home" | "subs" | "insights" | "settings";

function TabIcon({ name, color }: { name: TabIconName; color: ColorValue }) {
  if (name === "home") {
    return (
      <View style={styles.icon}>
        <View style={[styles.homeRoof, { borderBottomColor: color }]} />
        <View style={[styles.homeBody, { borderColor: color }]} />
      </View>
    );
  }
  if (name === "subs") {
    return (
      <View style={styles.icon}>
        <View style={[styles.subsBar, { backgroundColor: color }]} />
        <View style={[styles.subsBar, { backgroundColor: color }]} />
        <View style={[styles.subsBar, { backgroundColor: color }]} />
      </View>
    );
  }
  if (name === "insights") {
    return (
      <View style={[styles.icon, styles.insights]}>
        <View style={[styles.insightsBar, { backgroundColor: color, height: 6 }]} />
        <View style={[styles.insightsBar, { backgroundColor: color, height: 11 }]} />
        <View style={[styles.insightsBar, { backgroundColor: color, height: 16 }]} />
      </View>
    );
  }
  return (
    <View style={styles.icon}>
      <View style={[styles.gearOuter, { borderColor: color }]}>
        <View style={[styles.gearInner, { backgroundColor: color }]} />
      </View>
    </View>
  );
}

export default function AppTabsLayout() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedText,
        tabBarStyle: {
          ...styles.tabBar,
          height: 60 + insets.bottom,
          paddingBottom: Math.max(insets.bottom, 8),
        },
        tabBarLabelStyle: styles.tabLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color }) => <TabIcon color={color} name="home" />,
        }}
      />
      <Tabs.Screen
        name="subs"
        options={{
          title: "Subs",
          tabBarIcon: ({ color }) => <TabIcon color={color} name="subs" />,
        }}
      />
      <Tabs.Screen
        name="insights"
        options={{
          title: "Insights",
          tabBarIcon: ({ color }) => <TabIcon color={color} name="insights" />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ color }) => <TabIcon color={color} name="settings" />,
        }}
      />
      <Tabs.Screen name="add" options={{ href: null }} />
      <Tabs.Screen name="subscription/[id]" options={{ href: null }} />
      <Tabs.Screen name="edit/[id]" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.surface,
    borderTopColor: colors.divider,
    paddingTop: 6,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  icon: {
    alignItems: "center",
    height: 22,
    justifyContent: "center",
    width: 22,
  },
  homeRoof: {
    borderBottomWidth: 8,
    borderLeftColor: "transparent",
    borderLeftWidth: 8,
    borderRightColor: "transparent",
    borderRightWidth: 8,
    height: 0,
    width: 0,
  },
  homeBody: {
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    borderTopWidth: 0,
    borderWidth: 2,
    height: 8,
    marginTop: -1,
    width: 12,
  },
  subsBar: {
    borderRadius: 1,
    height: 2,
    marginVertical: 1.5,
    width: 16,
  },
  insights: {
    alignItems: "flex-end",
    flexDirection: "row",
    gap: 3,
    justifyContent: "center",
  },
  insightsBar: {
    borderRadius: 1,
    width: 3,
  },
  gearOuter: {
    alignItems: "center",
    borderRadius: 8,
    borderWidth: 2,
    height: 16,
    justifyContent: "center",
    width: 16,
  },
  gearInner: {
    borderRadius: 2,
    height: 4,
    width: 4,
  },
});
