import { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X, Image, Paperclip, Minimize2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export interface ChatUser {
  id: string;
  name: string;
  role: "admin" | "user";
}

export interface ChatMessage {
  id: string;
  senderId: string;
  text: string;
  createdAt: number;
  status?: "sending" | "sent" | "read";
}

interface FloatingChatProProps {
  currentUser: ChatUser;
  adminUser: ChatUser;
  messages: ChatMessage[];
  onSendMessage: (text: string) => void;
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  unreadCount?: number;
  isTyping?: boolean;
}

export default function FloatingChatPro({
  currentUser,
  adminUser,
  messages,
  onSendMessage,
  isOpen,
  setIsOpen,
  unreadCount = 0,
  isTyping = false,
}: FloatingChatProProps) {
  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (isOpen) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isTyping, isOpen]);

  const handleSend = () => {
    if (!input.trim()) return;
    onSendMessage(input);
    setInput("");
  };

  return (
    <>
      <motion.button
        drag
        dragMomentum={false}
        onDragStart={() => setIsDragging(true)}
        onDragEnd={(_, info) => {
          setIsDragging(false);
          setPosition({ x: position.x + info.offset.x, y: position.y + info.offset.y });
        }}
        style={{ x: position.x, y: position.y }}
        onClick={() => {
          if (!isDragging) setIsOpen(!isOpen);
        }}
        className="fixed bottom-6 right-6 z-[100] flex cursor-pointer items-center gap-2 rounded-full bg-blue-600 px-5 py-3 text-white shadow-2xl hover:bg-blue-700 transition-colors"
      >
        {isOpen ? <Minimize2 size={20} /> : <MessageCircle size={20} />}
        <span className="font-medium">{isOpen ? "Minimize" : "Chat"}</span>
        {!isOpen && unreadCount > 0 && (
          <span className="ml-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold">
            {unreadCount}
          </span>
        )}
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            drag
            dragMomentum={false}
            onDragStart={() => setIsDragging(true)}
            onDragEnd={(_, info) => {
              setIsDragging(false);
              setPosition({ x: position.x + info.offset.x, y: position.y + info.offset.y });
            }}
            style={{ x: position.x, y: position.y }}
            initial={{ opacity: 0, y: 40, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.9 }}
            className="fixed bottom-24 right-6 z-[100] flex h-[560px] w-[380px] max-w-[calc(100vw-48px)] flex-col overflow-hidden rounded-2xl border border-stone-100 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between bg-blue-600 px-4 py-3 text-white cursor-move">
              <div className="flex items-center gap-3">
                 <div className="relative">
                    <div className="h-8 w-8 rounded-full bg-white/20 flex items-center justify-center text-sm font-bold">
                        {adminUser.name.charAt(0)}
                    </div>
                    <div className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-400 border-2 border-blue-600"></div>
                 </div>
                 <div>
                    <p className="text-sm font-semibold leading-tight">{adminUser.name}</p>
                    <p className="text-xs opacity-80 leading-tight">Online • Balas cepat</p>
                 </div>
              </div>
              <button onClick={() => setIsOpen(false)} className="opacity-80 hover:opacity-100 transition-opacity">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto bg-gray-50 px-3 py-4 custom-scroll">
              {messages.length === 0 && (
                  <div className="flex h-full flex-col items-center justify-center text-center opacity-50">
                      <MessageCircle size={48} className="mb-2" />
                      <p className="text-sm">Belum ada pesan</p>
                  </div>
              )}
              {messages.map((msg) => {
                const isMe = msg.senderId === currentUser.id;
                return (
                  <div key={msg.id} className={`flex ${isMe ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm shadow-sm ${
                        isMe
                          ? "bg-blue-600 text-white rounded-br-none"
                          : "bg-white text-gray-800 border border-gray-100 rounded-bl-none"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                      <p className={`mt-1 text-[10px] ${isMe ? "text-blue-100" : "text-gray-400"} text-right`}>
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                  </div>
                );
              })}

              {isTyping && (
                <div className="flex justify-start">
                    <div className="bg-white border border-gray-100 rounded-2xl rounded-bl-none px-4 py-2 shadow-sm">
                        <div className="flex gap-1">
                            <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                            <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                            <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                        </div>
                    </div>
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            <div className="border-t bg-white p-3">
              <div className="mb-2 flex gap-3 text-gray-400 px-1">
                <button className="hover:text-blue-600 transition-colors"><Image size={18} /></button>
                <button className="hover:text-blue-600 transition-colors"><Paperclip size={18} /></button>
              </div>

              <div className="flex items-center gap-2 rounded-full bg-gray-100 px-2 py-1 border border-gray-200 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500 transition-all">
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSend()}
                  placeholder="Ketik pesan..."
                  className="flex-1 bg-transparent px-3 py-2 text-sm outline-none text-gray-800 placeholder:text-gray-400"
                />
                <button
                    onClick={handleSend}
                    disabled={!input.trim()}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                    <Send size={16} />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
