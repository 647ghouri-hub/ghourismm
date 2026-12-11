import React from 'react';
import {
  Camera,
  Facebook,
  Globe,
  MessageCircle,
  Music2,
  Send,
  Share2,
  Youtube,
} from 'lucide-react';
import { PlatformId } from '../../types/smm';

export function PlatformIcon({
  platform,
  className = 'w-4 h-4',
}: {
  platform: PlatformId | string;
  className?: string;
}) {
  switch (platform) {
    case 'Instagram':
      return <Camera className={className} />;
    case 'TikTok':
      return <Music2 className={className} />;
    case 'YouTube':
      return <Youtube className={className} />;
    case 'Facebook':
      return <Facebook className={className} />;
    case 'Telegram':
      return <Send className={className} />;
    case 'X':
      return <Share2 className={className} />;
    case 'All':
      return <Globe className={className} />;
    default:
      return <MessageCircle className={className} />;
  }
}
