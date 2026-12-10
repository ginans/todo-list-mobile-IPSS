import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardTypeOptions,
  Platform,
  StyleProp,
  TextInput as NativeTextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { TextInput, HelperText } from 'react-native-paper';
import { appTheme, semanticColors } from '../../theme/app-theme';
import { styles } from './styles/app-input.styles';

const INPUT_THEME = { roundness: 12 };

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
  // En Android (Fabric / teclados con predicción como Samsung Keyboard), pasar `value` controlado
  // en cada pulsación provoca saltos de cursor al editar en medio del texto; se usa `defaultValue`
  // nativo y solo se resincroniza por `key` ante cambios externos (limpiar modal o cargar edición).
  const useUncontrolledAndroid = Platform.OS === 'android' && keyboardType !== 'number-pad';
  const lastEmittedValueRef = useRef(value);
  const [syncKey, setSyncKey] = useState(0);

  useEffect(() => {
    if (useUncontrolledAndroid && value !== lastEmittedValueRef.current) {
      lastEmittedValueRef.current = value;
      setSyncKey((prev) => prev + 1);
    }
  }, [value, useUncontrolledAndroid]);

  const handleChangeText = useCallback(
    (text: string) => {
      lastEmittedValueRef.current = text;
      onChangeText(text);
    },
    [onChangeText]
  );

  const renderAndroidInput = useCallback<
    NonNullable<React.ComponentProps<typeof TextInput>['render']>
  >(
    (inputProps) => {
      const { ref: inputRef, value: controlledVal, ...restProps } = inputProps;
      return (
        <NativeTextInput
          {...restProps}
          ref={inputRef as unknown as React.Ref<React.ComponentRef<typeof NativeTextInput>>}
          key={syncKey}
          defaultValue={controlledVal ?? ''}
        />
      );
    },
    [syncKey]
  );

  return (
    <View style={[styles.container, style]}>
      <TextInput
        mode="outlined"
        label={label}
        value={value}
        onChangeText={handleChangeText}
        render={useUncontrolledAndroid ? renderAndroidInput : undefined}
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
        theme={INPUT_THEME}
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
