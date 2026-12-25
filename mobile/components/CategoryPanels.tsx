import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { fontFamily, palette, spacing } from '@/theme';

const PANELS = [
  {
    category: 'DORM',
    image: require('@/assets/images/landing/dorm-panel.jpg'),
    name: 'Dorm',
    title: 'Set up the room',
    body: 'Desks, lamps, fridges, and whatever will not fit in the car home.',
  },
  {
    category: 'CLOTHES',
    image: require('@/assets/images/landing/clothing.jpg'),
    name: 'Clothes',
    title: 'Closet clear-out',
    body: 'Jackets, denim, and everyday wear someone is done with.',
  },
  {
    category: 'SCHOOL',
    image: require('@/assets/images/landing/school-supplies.jpg'),
    name: 'School',
    title: "Last term's kit",
    body: 'Textbooks, lab parts, and supplies from people who passed the class.',
  },
  {
    category: 'OTHER',
    image: require('@/assets/images/landing/electronics.jpg'),
    name: 'Tech',
    title: 'Chargers to cameras',
    body: 'Headphones, drones, and the rest of the small electronics.',
  },
  {
    category: 'SERVICES',
    image: require('@/assets/images/landing/services-swag.jpg'),
    name: 'Services',
    title: 'Ask someone who has done it',
    body: 'Tutoring, CS interview prep, and resume help from other students.',
  },
  {
    category: 'SUBLEASE',
    image: require('@/assets/images/landing/sublease.jpg'),
    name: 'Sublease',
    title: 'A room for the summer',
    body: 'Rooms and sublets near campus, student to student.',
  },
] as const;

export function CategoryPanels() {
  const router = useRouter();
  const [open, setOpen] = useState(0);

  return (
    <View style={styles.stack}>
      {PANELS.map((panel, i) => {
        const active = i === open;
        return (
          <View key={panel.name} style={[styles.panel, active ? styles.panelOpen : styles.panelClosed]}>
            <Image source={panel.image} style={styles.photo} contentFit="cover" />
            <View style={[styles.dim, { opacity: active ? 0.2 : 0.5 }]} />
            <LinearGradient
              colors={['transparent', 'rgba(0,0,0,0.6)', 'rgba(0,0,0,0.95)']}
              locations={[0.25, 0.7, 1]}
              style={StyleSheet.absoluteFill}
            />
            <Pressable
              onPress={() => setOpen(i)}
              accessibilityRole="button"
              accessibilityState={{ expanded: active }}
              accessibilityLabel={panel.name}
              style={styles.hit}
            >
              {!active ? <Text style={styles.rail}>{panel.name}</Text> : null}
              {active ? <Text style={styles.lettering}>{panel.name}</Text> : null}
            </Pressable>
            {active ? (
              <View style={styles.caption}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.title}>{panel.title}</Text>
                  <Text style={styles.body}>{panel.body}</Text>
                </View>
                <Pressable
                  onPress={() => router.push(`/listings?category=${panel.category}`)}
                  accessibilityRole="link"
                  accessibilityLabel={`Browse ${panel.name}`}
                  style={({ pressed }) => [styles.browse, pressed && { opacity: 0.8 }]}
                >
                  <Text style={styles.browseLabel}>Browse</Text>
                  <ArrowRight size={14} color="#ffffff" />
                </Pressable>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8, height: 680 },
  panel: {
    overflow: 'hidden',
    borderRadius: 6,
    backgroundColor: '#1a1a1a',
  },
  panelClosed: { flex: 1 },
  panelOpen: { flex: 5 },
  photo: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: 340,
    marginTop: -170,
  },
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000000' },
  hit: { ...StyleSheet.absoluteFillObject },
  rail: {
    position: 'absolute',
    left: 16,
    top: '50%',
    marginTop: -12,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 20,
    letterSpacing: -0.6,
    color: '#ffffff',
  },
  lettering: {
    position: 'absolute',
    left: 20,
    top: '34%',
    marginTop: -32,
    fontFamily: 'InstrumentSerifItalic',
    fontSize: 56,
    lineHeight: 60,
    color: '#ffffff',
  },
  caption: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.5)',
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.base,
  },
  title: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 20,
    letterSpacing: -0.6,
    color: '#ffffff',
  },
  body: {
    marginTop: 4,
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 19,
    color: 'rgba(255,255,255,0.8)',
  },
  browse: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  browseLabel: {
    fontFamily: fontFamily.bodyMedium,
    fontSize: 14,
    color: '#ffffff',
  },
});
