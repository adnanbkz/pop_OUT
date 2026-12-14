function score(story,petFirst)
if nargin<2, petFirst=false; end
if nargin<1, story=false; end
% 15 bars of original synth, percussion and picture cues. No sample files.
fs=48000;
mix=zeros(30*fs,2);
rng(73);
chords=[50 57 60 64 65; 46 53 57 60 62; 41 48 52 55 57; 48 55 58 62 64];
root=[38 34 29 36];
bars=[1 1 2 3 4 1 2 4 1 1 2 3 4 1 1];
for b=0:14
    r=bars(b+1);
    % Sidechained velvet chords and a short upbeat stab
    for s=[0 .875 1.375]
        if (b==8 || b>=13) && s~=0, continue, end
        len=.38+1.24*(s==0);
        t=time(len);
        for j=1:5
            f=hz(chords(r,j)+12);
            v=sin(2*pi*f*.997*t)+sin(2*pi*f*1.003*t+.21)+.36*sin(4*pi*f*t);
            env=(1-exp(-t*55)).*exp(-2*t/len).*(1-.89*exp(-mod(t+s,.5)*14));
            put(2*b+s,.037*v.*env.*fade(t,.12),(-1)^j*.62);
        end
    end
    if b~=8 && b<14
        for k=0:3
            a=2*b+k/2;
            if a==11.5 || a==15.5 || a>=27, continue,end
            t=time(.38);
            kick=sin(2*pi*(49*t+2.35*(1-exp(-t*54))+.14*(1-exp(-t*900))));
            put(a,.84*kick.*exp(-t*10)+.11*randn(size(t)).*exp(-320*t),0);
            if mod(k,2)==1
                t=time(.20);
                noise=diff([0;randn(size(t))]);
                env=exp(-19*t)+1.2*exp(-260*mod(t,.012)).*(t<.036);
                put(a,.103*noise.*env+.22*sin(2*pi*190*t).*exp(-37*t),.1);
                put(a+.009,.067*flipud(noise).*env,-.6);
            end
            if b>0
                for off=[.132 .25 .391]
                    if off~= .25 && mod(k+b,2)==0, continue, end
                    t=time(.13);
                    hat=diff([0;randn(size(t))]).*exp(-t*(105-80*(off==.25)));
                    put(a+off,(.018+.025*(off==.25))*hat,(-1)^k*.48);
                end
            end
        end
        for note=[0 .375 .745 1 1.26 1.625 1.875; 0 12 0 0 7 12 10; .31 .11 .22 .21 .22 .16 .11]
            if 2*b+note(1)>=27, continue,end
            t=time(note(3)); f=hz(root(r)+note(2));
            v=sin(2*pi*f*t+.58*exp(-15*t).*sin(4*pi*f*t))+.24*sin(4*pi*f*t);
            put(2*b+note(1),.39*tanh(v*1.6).*(1-exp(-130*t)).*fade(t,.04).*exp(-t*2),0);
        end
    end
    if ~story && ismember(b,[1 2 3 6 7 9 10 11 12])
        for note=[.25 .63 1.125 1.75; 3 5 4 2]
            bell(2*b+note(1),chords(r,note(2))+12,.145,(-1)^note(2)*.34);
        end
    end
end
if story
    % Unpitched keyboard and mouse transients replace the pitched UI sequence.
    if petFirst
        keysAt=[9.18:.04:9.75 12.37:.145:15.12 20.54:.12:22.10];
        clicks=[2 5 8 9 10 10.5 11.5 16 17 19.5 24 25 27];
        sweeps=[2 3.5 5 9 12 16 19.5 23 25 27];
    else
        keysAt=[5.65:.078:6.76 10.37:.145:13.12 22.54:.12:24.49];
        clicks=[2 5 7.5 9.5 14 17.5 21 25 27];
        sweeps=[2 3.5 5 10 14 17.5 21 25 27];
    end
    for a=keysAt
        t=time(.055);
        key=filter(.3,[1 -.7],randn(size(t)));
        put(a,.102*key.*exp(-t*143),.34*sin(97*a));
        put(a+.026,.041*flipud(key).*exp(-t*181),-.1);
    end
    for a=clicks
        t=time(.07);
        put(a,.14*randn(size(t)).*exp(-175*t)+.21*sin(2*pi*138*t).*exp(-66*t),0);
        put(a+.035,.09*randn(size(t)).*exp(-168*t),.15);
    end
else
    % Individual letter plops, mouse switches and finger contacts
    for j=0:6
        pop(.11*j,[50 57 60 64 65 69 72],j+1,.25,j/4-.75);
    end
    for a=[3 3.5 4.5 5 5.25 5.5 8.5 9.5 12 17:.5:18.5 19:.5:20.5 21 21.5 22 23 25 27 28]
        t=time(.065);
        put(a,.21*randn(size(t)).*exp(-t*185)+.36*sin(2*pi*680*t).*exp(-t*110),0);
        put(a+.031,.12*randn(size(t)).*exp(-t*175),.2);
        pop(a, [62 65 69 72],1+mod(round(2*a),4),.23,.3*sin(a));
    end
    sweeps=[1.75 3 4.5 7 9.5 12 14.5 16 19 21 23 25 27 28];
end
for a=sweeps
    len=.34+.32*ismember(a,[3 7 16 19 27]);
    t=time(len+.48);
    for p=[-1 1]
        air=filter(.18,[1 -.82],randn(size(t)));
        env=exp(-abs(t-len)*10).*(1-exp(-16*t));
        put(a-len,.46*air.*env,p);
    end
    t=time(.65);
    put(a,.44*sin(2*pi*(37*t+2*(1-exp(-20*t)))).*exp(-7*t),0);
end
if ~story
    for j=0:3
        keys=[62 65 69 74];
        bell(17+.5*j,keys(j+1),.32,j/2-.75);
    end
    for a=[12 14.5 27.97]
        keys=[62 69 74 77 81];
        for j=1:5
            bell(a+.075*(j-1),keys(j),.25,(-1)^j*.42);
        end
    end
end
% Delay and soft clipping, then end on the logo's decay
mix=mix+.14*circshift([mix(1:end-18000,[2 1]); zeros(18000,2)],18000);
mix=.91*tanh(1.34*mix).*fade(time(30),.45);
file='score.wav';
if story, file='concentrate.wav'; end
if story && petFirst, file='pet-first.wav'; end
audiowrite(fullfile('out',file),mix,fs,'BitsPerSample',24);
fprintf('%.2f seconds. Peak %.3f, RMS %.3f\n',size(mix,1)/fs,max(abs(mix(:))),sqrt(mean(mix(:).^2)));
    function x=time(d)
        x=(0:round(fs*d)-1)'/fs;
    end
    function x=fade(u,d)
        x=min(1,(u(end)-u)/d);
    end
    function x=hz(n)
        x=440*2.^((n-69)/12);
    end
    function put(at,v,p)
        idx=round(at*fs)+(1:numel(v));
        ok=idx>0 & idx<=size(mix,1);
        mix(idx(ok),:)=mix(idx(ok),:)+v(ok)*sqrt([1-p 1+p]/2);
    end
    function bell(at,n,vol,p)
        u=time(1.3);
        ph=2*pi*hz(n)*u;
        v=sin(ph+1.5*exp(-13*u).*sin(2*ph))+.25*sin(2.004*ph);
        put(at,vol*v.*exp(-5*u).*(1-exp(-250*u)),p);
    end
    function pop(at,notes,k,vol,p)
        u=time(.16);
        put(at,vol*sin(2*pi*hz(notes(k))*(u-.016*(1-exp(-50*u)))).*exp(-27*u),p);
    end
end
