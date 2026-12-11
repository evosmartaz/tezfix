import React, { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText, Button, Card, Stars, TextField, colors, spacing, useT } from '@tezfiks/mobile';

export const RATING_COMMENT_MAX = 500;

export interface RatingFormProps {
  title: string;
  subtitle?: string | null;
  heading: string;
  submitting?: boolean;
  error?: string | null;
  onSubmit: (rating: { stars: number; comment?: string }) => void;
  /** Shown between the rating card and the submit button (board C2: the payment summary card). */
  children?: ReactNode;
  testID?: string;
}

/**
 * Board 02 C2 "İş tamamlandı!": black check, H1, "Elvin M. · Santexnik · Sifariş #2847", then a white card with
 * "Ustanın işini qiymətləndirin", 1–5 stars and an optional comment.
 */
export function RatingForm({ title, subtitle, heading, submitting, error, onSubmit, children, testID = 'rating-form' }: RatingFormProps) {
  const { t } = useT();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const submit = () => {
    if (stars < 1) {
      setProblem(t('rate.starsRequired'));
      return;
    }
    setProblem(null);
    const c = comment.trim();
    onSubmit(c ? { stars, comment: c } : { stars });
  };
  return (
    <View testID={testID}>
      <View style={styles.hero}>
        <View style={styles.check}>
          <Ionicons name="checkmark" size={40} color={colors.textInverse} />
        </View>
        <AppText variant="h1" align="center">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="small" color="textMuted" align="center" style={styles.subtitle} testID={`${testID}-subtitle`}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <Card style={styles.card}>
        <AppText variant="h3" align="center" style={styles.heading}>
          {heading}
        </AppText>
        <View style={styles.stars}>
          <Stars
            value={stars}
            onChange={(v) => {
              setStars(v);
              setProblem(null);
            }}
            size={36}
            testID={`${testID}-stars`}
          />
          {/* The missing stars are said under the stars; the optional comment field is not the one in error (QA TZ-017). */}
          {problem ? (
            <AppText variant="caption" color="danger" style={styles.problem} accessibilityLiveRegion="polite" testID={`${testID}-stars-error`}>
              {problem}
            </AppText>
          ) : null}
        </View>
        <TextField
          placeholder={t('rate.commentPlaceholder')}
          accessibilityLabel={t('rate.commentPlaceholder')}
          value={comment}
          onChangeText={setComment}
          multiline
          maxLength={RATING_COMMENT_MAX}
          testID={`${testID}-comment`}
        />
      </Card>
      {/* A failed send (network, server) is about the whole form, not about the comment. */}
      {error ? (
        <AppText variant="small" color="danger" style={styles.sendError} accessibilityLiveRegion="polite" testID={`${testID}-error`}>
          {error}
        </AppText>
      ) : null}
      {children}
      <Button title={t('rate.submit')} onPress={submit} loading={submitting} testID={`${testID}-submit`} />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', marginTop: spacing.lg, marginBottom: spacing.xl },
  check: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  subtitle: { marginTop: spacing.xs },
  card: { marginBottom: spacing.md },
  heading: { marginBottom: spacing.md },
  stars: { alignItems: 'center', marginBottom: spacing.md },
  problem: { marginTop: spacing.xs },
  sendError: { marginBottom: spacing.md },
});
