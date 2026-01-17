import { useState, useEffect, useRef } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { ScrollArea } from './ui/scroll-area';
import { MoreVertical, Send, Paperclip, Image as ImageIcon, File, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { format } from 'date-fns';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

export default function ChatWindow({ chat, user, token, onChatUpdate }) {
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const scrollRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (chat) {
      loadMessages();
      // Poll for new messages every 3 seconds
      const interval = setInterval(pollNewMessages, 3000);
      return () => clearInterval(interval);
    }
  }, [chat?.id]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  };

  const loadMessages = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(
        `${BACKEND_URL}/api/chats/${chat.id}/messages?limit=100`,
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );
      if (response.ok) {
        const data = await response.json();
        setMessages(data);
        // Mark messages as read
        markAsRead(data.filter(m => m.sender_id !== user.id).map(m => m.id));
      }
    } catch (error) {
      console.error('Error loading messages:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const pollNewMessages = async () => {
    if (!chat || messages.length === 0) return;

    try {
      const lastMessageTime = messages[messages.length - 1]?.timestamp;
      const response = await fetch(
        `${BACKEND_URL}/api/chats/${chat.id}/poll?after=${encodeURIComponent(lastMessageTime)}`,
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );
      if (response.ok) {
        const newMessages = await response.json();
        if (newMessages.length > 0) {
          setMessages(prev => [...prev, ...newMessages]);
          // Mark new messages as read
          markAsRead(newMessages.filter(m => m.sender_id !== user.id).map(m => m.id));
          onChatUpdate();
        }
      }
    } catch (error) {
      console.error('Error polling messages:', error);
    }
  };

  const markAsRead = async (messageIds) => {
    if (messageIds.length === 0) return;

    try {
      await fetch(`${BACKEND_URL}/api/messages/status`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message_ids: messageIds,
          status: 'read'
        })
      });
    } catch (error) {
      console.error('Error marking messages as read:', error);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || isSending) return;

    setIsSending(true);
    const messageText = newMessage;
    setNewMessage('');

    try {
      const response = await fetch(`${BACKEND_URL}/api/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          chat_id: chat.id,
          content: messageText,
          type: 'text'
        })
      });

      if (response.ok) {
        const message = await response.json();
        setMessages(prev => [...prev, message]);
        onChatUpdate();
      } else {
        toast.error('Failed to send message');
        setNewMessage(messageText);
      }
    } catch (error) {
      toast.error('Network error');
      setNewMessage(messageText);
    } finally {
      setIsSending(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const uploadResponse = await fetch(`${BACKEND_URL}/api/upload`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData
      });

      if (!uploadResponse.ok) {
        toast.error('File upload failed');
        return;
      }

      const uploadData = await uploadResponse.json();

      // Determine file type
      let fileType = 'file';
      if (file.type.startsWith('image/')) fileType = 'image';
      else if (file.type.startsWith('video/')) fileType = 'video';
      else if (file.type.startsWith('audio/')) fileType = 'audio';

      // Send message with file
      const messageResponse = await fetch(`${BACKEND_URL}/api/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          chat_id: chat.id,
          content: file.name,
          type: fileType,
          file_url: uploadData.url,
          file_name: file.name,
          file_type: file.type
        })
      });

      if (messageResponse.ok) {
        const message = await messageResponse.json();
        setMessages(prev => [...prev, message]);
        onChatUpdate();
        toast.success('File sent!');
      } else {
        toast.error('Failed to send file');
      }
    } catch (error) {
      toast.error('Upload error');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const getInitials = (name) => {
    return name
      ?.split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || '?';
  };

  const getChatDisplay = () => {
    if (chat.type === 'direct' && chat.other_user) {
      return {
        name: chat.other_user.name,
        avatar: chat.other_user.avatar_url,
        online: chat.other_user.online
      };
    } else if (chat.type === 'group') {
      return {
        name: chat.name || 'Group Chat',
        avatar: chat.avatar_url,
        online: false
      };
    }
    return { name: 'Unknown', avatar: null, online: false };
  };

  const display = getChatDisplay();

  const renderMessage = (message) => {
    const isOwn = message.sender_id === user.id;
    const time = format(new Date(message.timestamp), 'HH:mm');

    return (
      <motion.div
        key={message.id}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className={`flex gap-2 mb-4 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}
        data-testid={`message-${message.id}`}
      >
        {!isOwn && (
          <Avatar className="h-8 w-8 flex-shrink-0">
            <AvatarImage src={message.sender_avatar} />
            <AvatarFallback className="bg-primary/20 text-primary text-xs">
              {getInitials(message.sender_name)}
            </AvatarFallback>
          </Avatar>
        )}

        <div className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'} max-w-[70%]`}>
          {!isOwn && (
            <span className="text-xs text-muted-foreground mb-1 px-2">
              {message.sender_name}
            </span>
          )}
          
          <div
            className={`px-4 py-2 rounded-2xl ${
              isOwn
                ? 'bg-primary text-primary-foreground rounded-tr-sm'
                : 'bg-secondary text-secondary-foreground rounded-tl-sm'
            }`}
          >
            {message.type === 'text' ? (
              <p className="text-sm break-words">{message.content}</p>
            ) : message.type === 'image' ? (
              <div>
                <img
                  src={`${BACKEND_URL}${message.file_url}`}
                  alt={message.file_name}
                  className="rounded-lg max-w-full h-auto mb-2"
                />
                <p className="text-xs opacity-80">{message.file_name}</p>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <File className="h-4 w-4" />
                <div>
                  <p className="text-sm font-medium">{message.file_name}</p>
                  <a
                    href={`${BACKEND_URL}${message.file_url}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs underline opacity-80"
                  >
                    Download
                  </a>
                </div>
              </div>
            )}
          </div>
          
          <span className="text-xs text-muted-foreground mt-1 px-2">
            {time}
          </span>
        </div>
      </motion.div>
    );
  };

  return (
    <div className="flex-1 flex flex-col bg-white dark:bg-slate-950 h-screen" data-testid="chat-window">
      {/* Chat Header */}
      <div className="border-b border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative">
              <Avatar className="h-10 w-10">
                <AvatarImage src={display.avatar} />
                <AvatarFallback className="bg-primary/20 text-primary">
                  {getInitials(display.name)}
                </AvatarFallback>
              </Avatar>
              {display.online && (
                <span className="absolute bottom-0 right-0 block h-3 w-3 rounded-full ring-2 ring-white dark:ring-slate-900 bg-accent" />
              )}
            </div>
            <div>
              <h3 className="font-semibold" style={{ fontFamily: 'Manrope, sans-serif' }}>
                {display.name}
              </h3>
              <p className="text-xs text-muted-foreground">
                {display.online ? 'Online' : 'Offline'}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="rounded-full">
            <MoreVertical className="h-5 w-5" />
          </Button>
        </div>
      </div>

      {/* Messages Area */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 bg-slate-50 dark:bg-slate-950"
        data-testid="messages-area"
      >
        {isLoading ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex items-center justify-center h-full text-muted-foreground">
            <p>No messages yet. Start the conversation!</p>
          </div>
        ) : (
          <AnimatePresence>
            {messages.map(renderMessage)}
          </AnimatePresence>
        )}
      </div>

      {/* Input Area */}
      <div className="border-t border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-900">
        <form onSubmit={handleSendMessage} className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={handleFileUpload}
            disabled={isUploading}
          />
          
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="rounded-full flex-shrink-0"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            data-testid="attach-file-button"
          >
            {isUploading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Paperclip className="h-5 w-5" />
            )}
          </Button>

          <Textarea
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder="Type a message..."
            className="resize-none rounded-3xl min-h-[48px] max-h-32 bg-slate-50 dark:bg-slate-800 border-0 focus-visible:ring-1 focus-visible:ring-primary/50"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage(e);
              }
            }}
            data-testid="message-input"
          />

          <Button
            type="submit"
            size="icon"
            className="rounded-full flex-shrink-0 h-12 w-12"
            disabled={!newMessage.trim() || isSending}
            data-testid="send-message-button"
          >
            {isSending ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Send className="h-5 w-5" />
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}