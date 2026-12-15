import React from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { StaffPerformanceCard } from '../../../components/StaffPerformanceCard'
import { styles } from '../HomeScreen.styles'
import type { UserAccount, StaffPerformance } from '../../../types'

export interface PersonalShiftCardProps {
  currentUser: UserAccount | null
  myPerformance: StaffPerformance | null
  myPerfPeriod: 'today' | '7d' | 'month'
  setMyPerfPeriod: (p: 'today' | '7d' | 'month') => void
  onOpenMyPerfModal: () => void
  onOpenDailySettlement?: () => void
  compact?: boolean
}

export const PersonalShiftCard: React.FC<PersonalShiftCardProps> = ({
  currentUser,
  myPerformance,
  myPerfPeriod,
  setMyPerfPeriod,
  onOpenMyPerfModal,
  onOpenDailySettlement,
  compact = false,
}) => {
  if (!currentUser) return null

  const firstName = currentUser.name ? currentUser.name.split(' ')[0] : 'Staff'

  if (compact) {
    const sales = Number(myPerformance?.summary?.total_revenue ?? myPerformance?.total_revenue ?? 0)
    const orders = Number(myPerformance?.summary?.total_orders ?? myPerformance?.total_orders ?? 0)
    const comm = Number(myPerformance?.summary?.total_incentive ?? myPerformance?.total_incentive ?? 0)

    return (
      <View testID="card-compact-my-shift" style={styles.compactShiftCard}>
        <TouchableOpacity
          style={styles.compactShiftLeft}
          onPress={onOpenMyPerfModal}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="View my shift performance and earnings"
        >
          <View style={styles.compactShiftIconBox}>
            <Ionicons name="person-outline" size={18} color="#924C00" />
          </View>
          <View style={styles.compactShiftTextWrap}>
            <Text style={styles.compactShiftTitle} numberOfLines={1}>
              My Shift · {firstName}
            </Text>
            <Text style={styles.compactShiftMeta} numberOfLines={1}>
              ${sales.toFixed(0)} sales · {orders} {orders === 1 ? 'order' : 'orders'} · +${comm.toFixed(2)} comm
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          testID="btn-compact-sign-off"
          style={styles.compactShiftCta}
          onPress={onOpenDailySettlement || onOpenMyPerfModal}
          activeOpacity={0.8}
          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Sign off daily sales"
        >
          <Text style={styles.compactShiftCtaText}>Sign Off</Text>
          <Ionicons name="chevron-forward" size={13} color="#924C00" />
        </TouchableOpacity>
      </View>
    )
  }

  const handlePressCard = () => {
    if (myPerfPeriod === 'today' && onOpenDailySettlement) {
      onOpenDailySettlement()
    } else {
      onOpenMyPerfModal()
    }
  }

  return (
    <StaffPerformanceCard
      performance={myPerformance}
      period={myPerfPeriod}
      onSelectPeriod={setMyPerfPeriod}
      onPressDetails={handlePressCard}
      greetingName={currentUser.name || 'Staff'}
      title={`Hello, ${firstName}`}
      badgeText={myPerfPeriod === 'today' ? 'Sign Off Sales' : 'My Earnings'}
      salesLabel="MY SALES"
      commissionLabel="MY COMMISSION"
      iconName="person"
    />
  )
}
