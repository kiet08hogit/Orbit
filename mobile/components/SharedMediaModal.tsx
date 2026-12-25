import React, { useMemo, useState } from 'react';
import { FlatList, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { ExternalLink } from 'lucide-react-native';
import { palette, radius, spacing, type } from '@/theme';
import { EmptyState, Segmented, Sheet } from '@/components/ui';
import { getImageUrl } from '@/lib/api';
import type { Message } from '@/lib/types';
import { ImageViewerModal } from '@/components/ImageViewerModal';

interface SharedMediaModalProps {
  visible: boolean;
  onClose: () => void;
  messages: Message[];
}

export function SharedMediaModal({ visible, onClose, messages }: SharedMediaModalProps) {
  const { images, links } = useMemo(() => {
    const imgs: string[] = [];
    const lnks: string[] = [];
    messages.forEach((m) => {
      if (m.imageUrls) {
        m.imageUrls.forEach((url) => imgs.push(url));
      }
      if (m.content) {
        const matches = m.content.match(/https?:\/\/[^\s]+/g);
        if (matches) {
          matches.forEach((match) => lnks.push(match));
        }
      }
    });
    return { images: imgs, links: lnks };
  }, [messages]);

  const [activeTab, setActiveTab] = useState<'media' | 'links'>('media');
  const [enlargedImage, setEnlargedImage] = useState<string | null>(null);

  const showMedia = activeTab === 'media';

  return (
    <Sheet visible={visible} onClose={onClose} title="Shared">
      <View style={styles.tabs}>
        <Segmented
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { key: 'media', label: `Photos ${images.length || ''}`.trim() },
            { key: 'links', label: `Links ${links.length || ''}`.trim() },
          ]}
        />
      </View>
      <FlatList
        key={activeTab}
        data={showMedia ? images : links}
        numColumns={showMedia ? 3 : 1}
        columnWrapperStyle={showMedia ? { gap: spacing.xxs } : undefined}
        keyExtractor={(item, index) => `${item}-${index}`}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <EmptyState
            title={showMedia ? 'No photos yet' : 'No links yet'}
            body="Anything shared in this chat is collected here."
          />
        }
        renderItem={({ item }) =>
          showMedia ? (
            <Pressable
              onPress={() => setEnlargedImage(item)}
              accessibilityRole="imagebutton"
              accessibilityLabel="View photo"
              style={styles.cell}
            >
              <Image source={{ uri: getImageUrl(item) }} style={styles.image} contentFit="cover" />
            </Pressable>
          ) : (
            <Pressable
              onPress={() => Linking.openURL(item).catch(() => {})}
              accessibilityRole="link"
              style={styles.link}
            >
              <Text style={[type.body, { flex: 1, color: palette.foreground }]} numberOfLines={1}>
                {item}
              </Text>
              <ExternalLink color={palette.body} size={18} strokeWidth={1.7} />
            </Pressable>
          )
        }
      />
      <ImageViewerModal
        visible={!!enlargedImage}
        onClose={() => setEnlargedImage(null)}
        imageUrl={enlargedImage ? getImageUrl(enlargedImage) : null}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  tabs: { paddingHorizontal: spacing.md, paddingBottom: spacing.base },
  list: { flexGrow: 1, paddingHorizontal: spacing.md, paddingBottom: spacing.xxl, gap: spacing.xxs },
  cell: { width: '32.4%', aspectRatio: 1 },
  image: { width: '100%', height: '100%', borderRadius: radius.md, backgroundColor: palette.secondary },
  link: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: palette.border,
  },
});
