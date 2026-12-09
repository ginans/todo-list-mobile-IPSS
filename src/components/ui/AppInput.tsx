import React from 'react';
import { KeyboardTypeOptions, TextInputProps, View, ViewStyle, StyleProp } from 'react-native';
import { TextInput, HelperText } from 'react-native-paper';
import { appTheme, semanticColors } from '../../theme/app-theme';
import { styles } from './styles/app-input.styles';

interface AppInputProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string;
  helperText?: string;
  multiline?: boolean;
  numberOfLines?: number;
  maxLength?: number;
  disabled?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  secureTextEntry?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export const AppInput: React.FC<AppInputProps> = ({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  helperText,
  multiline = false,
  numberOfLines = 1,
  maxLength,
  disabled = false,
  keyboardType,
  autoCapitalize,
  secureTextEntry = false,
  testID,
  style,
}) => {
  const hasError = Boolean(error);

  return (
    <View style={[styles.container, style]}>
      <TextInput
        mode="outlined"
        label={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        error={hasError}
        multiline={multiline}
        numberOfLines={numberOfLines}
        maxLength={maxLength}
        disabled={disabled}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        secureTextEntry={secureTextEntry}
        testID={testID}
        outlineColor={semanticColors.border}
        activeOutlineColor={appTheme.colors.primary}
        style={styles.input}
        theme={{
          roundness: 12,
        }}
      />
      {hasError ? (
        <HelperText type="error" visible={hasError} style={styles.helper}>
          {error}
        </HelperText>
      ) : helperText ? (
        <HelperText type="info" visible={true} style={styles.helper}>
          {helperText}
        </HelperText>
      ) : null}
    </View>
  );
};
