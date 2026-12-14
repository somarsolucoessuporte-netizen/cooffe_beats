"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { playClick } from "@/lib/sounds";
import AlertaPedidosSite from "@/components/equipe/AlertaPedidosSite";
import { COOKIE_DISPOSITIVO, ehCelular } from "@/lib/dispositivo";

const MUSICAS = [
  "/nastelbom-deep-house-351574.mp3",
  "/jyproject-silent-echoes_1_bip-405296.mp3",
  "/the_mountain-relaxed-house-159130.mp3",
];

const PARTICLES = [
  { top: "12%", left: "8%",  size: 6, dur: "9s",   delay: "0s" },
  { top: "25%", left: "88%", size: 4, dur: "7s",   delay: "1.2s" },
  { top: "55%", left: "5%",  size: 5, dur: "11s",  delay: "2.5s" },
  { top: "70%", left: "92%", size: 7, dur: "8s",   delay: "0.7s" },
  { top: "80%", left: "20%", size: 4, dur: "12s",  delay: "3s" },
  { top: "15%", left: "50%", size: 5, dur: "10s",  delay: "1.8s" },
  { top: "45%", left: "95%", size: 6, dur: "9s",   delay: "4s" },
  { top: "90%", left: "60%", size: 4, dur: "13s",  delay: "0.5s" },
  { top: "35%", left: "3%",  size: 5, dur: "7.5s", delay: "2s" },
];

// Tela inicial do totem (onde o D2 Mini fica parado): também recebe o alerta dos pedidos do site.
// Em celular não monta o alerta (mesma regra do layout do totem).
export default function Home() {
  const [celular, setCelular] = useState<boolean | null>(null);
  useEffect(() => {
    const cookie = (document.cookie.match(new RegExp(COOKIE_DISPOSITIVO + "=([^;]+)")) || [])[1];
    setCelular(ehCelular(navigator.userAgent, cookie));
  }, []);
  return (
    <AlertaPedidosSite modo="totem" celular={celular !== false}>
      <TelaInicial />
    </AlertaPedidosSite>
  );
}

function TelaInicial() {
  const router = useRouter();
  const [fase, setFase] = useState(0);
  const [logoError, setLogoError] = useState(false);
  const [hora, setHora] = useState("");
  const [tocando, setTocando] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(function() {
    try {
      var idx = Math.floor(Math.random() * MUSICAS.length);
      var audio = new Audio(MUSICAS[idx]);
      audio.volume = 0;
      audio.loop = true;
      audioRef.current = audio;
    } catch(e) {
      // áudio não suportado — continua sem música
    }
    return function() {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);


  useEffect(function() {
    setHora(new Date().toLocaleTimeString("pt-BR"));
    var clock = setInterval(function() {
      setHora(new Date().toLocaleTimeString("pt-BR"));
    }, 1000);
    var t1 = setTimeout(function() { setFase(1); }, 500);
    var t2 = setTimeout(function() { setFase(2); }, 1500);
    var t3 = setTimeout(function() { setFase(3); }, 2500);
    var redirect = setTimeout(function() { router.push("/identificacao"); }, 30000);
    return function() {
      clearInterval(clock);
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(redirect);
    };
  }, [router]);

  var toggleSom = function() {
    if (!audioRef.current) return;
    if (tocando) {
      var vol = audioRef.current.volume;
      var ref = audioRef.current;
      var fadeOut = setInterval(function() {
        vol -= 0.05;
        if (vol <= 0) {
          vol = 0;
          clearInterval(fadeOut);
          if (ref) ref.pause();
        }
        if (ref) ref.volume = vol;
      }, 50);
      setTocando(false);
    } else {
      var audio = audioRef.current;
      audio.play().catch(function() {});
      var v = 0;
      audio.volume = 0;
      var fadeIn = setInterval(function() {
        v += 0.03;
        if (v >= 0.3) {
          v = 0.3;
          clearInterval(fadeIn);
        }
        if (audio) audio.volume = v;
      }, 100);
      setTocando(true);
    }
  };

  var irParaCardapio = function() {
    playClick();
    var audio = audioRef.current;
    if (audio && tocando) {
      var vol = audio.volume;
      var fadeOut = setInterval(function() {
        vol = vol - 0.05;
        if (vol < 0) vol = 0;
        if (audio) audio.volume = vol;
        if (vol <= 0) {
          clearInterval(fadeOut);
          if (audio) audio.pause();
        }
      }, 100);
    }
    setTimeout(function() { router.push("/identificacao"); }, 600);
  };

  return (
    <div
      className="h-screen w-screen flex flex-col items-center justify-center select-none overflow-hidden"
      style={{ background: "#F6F0E5" }}
    >
      {PARTICLES.map(function(p, i) {
        return (
          <span
            key={i}
            className="particle absolute rounded-full pointer-events-none"
            style={{
              top: p.top,
              left: p.left,
              width: p.size,
              height: p.size,
              background: "rgba(59,36,21,0.12)",
              "--dur": p.dur,
              "--delay": p.delay,
            } as React.CSSProperties}
          />
        );
      })}

      <div className="flex flex-col items-center gap-8 px-8 text-center">
        {fase >= 1 && (
          !logoError ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src="/logo.png"
              alt="Coffee & Beats"
              width={200}
              height={200}
              style={{ objectFit: "contain" }}
              className={`w-48 h-48 ${fase >= 2 ? "logo-pulse" : "logo-reveal"}`}
              onError={function() { setLogoError(true); }}
            />
          ) : (
            <span className="logo-reveal text-8xl">☕</span>
          )
        )}

        {fase >= 2 && (
          <p className="slide-up text-xl text-amber-800/80">
            Onde o café encontra o ritmo da sua vida
          </p>
        )}

        {fase >= 3 && (
          <div className="slide-up flex flex-col items-center gap-5">
            {/* Ícones de acesso rápido */}
            <div className="flex gap-7 justify-center flex-wrap">
              {/* Cardápio */}
              <button
                onClick={irParaCardapio}
                className="flex flex-col items-center gap-2 touch-manipulation active:scale-95 transition-transform"
              >
                <div
                  className="w-24 h-24 rounded-full bg-[#F5ECD7] flex items-center justify-center p-4"
                  style={{ boxShadow: "0 4px 14px rgba(0,0,0,0.25)" }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo.png" alt="Cardápio" className="w-full h-full object-contain" />
                </div>
                <span className="text-sm font-medium text-[#3B2415]">Cardápio</span>
              </button>

              {/* Visor de Pedidos */}
              <button
                onClick={function() { playClick(); router.push("/fila"); }}
                className="flex flex-col items-center gap-2 touch-manipulation active:scale-95 transition-transform"
              >
                <div
                  className="w-24 h-24 rounded-full bg-[#F5ECD7] flex items-center justify-center p-4"
                  style={{ boxShadow: "0 4px 14px rgba(0,0,0,0.25)" }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo.png" alt="Visor de Pedidos" className="w-full h-full object-contain" />
                </div>
                <span className="text-sm font-medium text-[#3B2415]">Visor de Pedidos</span>
              </button>

              {/* Admin */}
              <button
                onClick={function() { playClick(); router.push("/pedidos"); }}
                className="flex flex-col items-center gap-2 touch-manipulation active:scale-95 transition-transform"
              >
                <div
                  className="w-24 h-24 rounded-full bg-[#F5ECD7] flex items-center justify-center p-4"
                  style={{ boxShadow: "0 4px 14px rgba(0,0,0,0.25)" }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/logo.png" alt="Admin" className="w-full h-full object-contain" />
                </div>
                <span className="text-sm font-medium text-[#3B2415]">Admin</span>
              </button>
            </div>

            {/* Botão principal */}
            <button
              onClick={irParaCardapio}
              className="mt-1 bg-cb-marrom text-cb-bege font-extrabold font-sans text-2xl
                         py-6 px-16 rounded-full min-h-[80px]
                         touch-manipulation btn-totem cta-pulse"
            >
              FAZER PEDIDO
            </button>
            <button
              onClick={function() { playClick(); router.push("/agendar"); }}
              className="bg-transparent border-2 border-amber-800/30 text-amber-800/60
                         font-bold font-sans text-base py-3 px-10 rounded-full
                         touch-manipulation hover:border-amber-800/50 transition-colors"
            >
              📅 Agendar Mesa
            </button>
            <p className="text-amber-700/60 text-sm">Toque em qualquer lugar para começar</p>
          </div>
        )}
      </div>

      {hora !== "" && (
        <div className="absolute bottom-6 right-8 font-mono text-sm text-amber-800/50 select-none">
          {hora}
        </div>
      )}

      <button
        onClick={toggleSom}
        className="absolute bottom-6 left-8 text-2xl opacity-50 hover:opacity-100 transition-opacity"
        title={tocando ? "Pausar música" : "Tocar música"}
      >
        {tocando ? "🔊" : "🔇"}
      </button>
    </div>
  );
}
