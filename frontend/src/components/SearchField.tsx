/** A search box with a cross to empty it. */
import { Ionicons } from "@expo/vector-icons";
import React, { useMemo } from "react";
import { StyleSheet, TextInput, TouchableOpacity, View } from "react-native";

import { useApp } from "@/src/contexts/AppContext";
import { useAppPalette } from "@/src/hooks/useAppPalette";
import { t } from "@/src/i18n/strings";
import { type Palette, radii } from "@/src/theme";

export function SearchField({ value, onChange, placeholder, testID, inRow = false }: {
  value: string; onChange: (text: string) => void; placeholder: string; testID: string; inRow?: boolean;
}) {
  const { palette } = useAppPalette();
  const styles = useMemo(() => makeStyles(palette), [palette]);
  const { lang } = useApp();
  return (
    <View style={[styles.field, inRow ? { flex: 1 } : styles.alone]}>
      <Ionicons name="search-outline" size={18} color={palette.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={palette.textSecondary}
        accessibilityLabel={placeholder}
        style={styles.input}
        maxLength={60}
        returnKeyType="search"
        testID={testID}
      />
      {value ? (
        <TouchableOpacity onPress={() => onChange("")} style={styles.clear} accessibilityRole="button" accessibilityLabel={t("clearSearch", lang)} testID={`${testID}-clear`}>
          <Ionicons name="close-circle" size={20} color={palette.textSecondary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const makeStyles = (palette: Palette) => StyleSheet.create({
  field: {
    flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, paddingLeft: 14,
    borderRadius: radii.md, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border,
  },
  alone: { marginHorizontal: 16, marginTop: 8 },
  // 16 or more: an iPhone zooms the page into a smaller field.
  input: { flex: 1, minWidth: 0, fontSize: 16, paddingVertical: 10, color: palette.textPrimary },
  clear: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
