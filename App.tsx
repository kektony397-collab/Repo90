
import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { RideStatus, Position } from './types';
import { FARE_CONFIG } from './constants';
import { haversineDistance } from './utils/geolocation';
import MeterDisplay from './components/MeterDisplay';
import ControlButton from './components/ControlButton';
import { PowerIcon, StopIcon, ArrowPathIcon, ExclamationTriangleIcon } from './components/Icons';

const App: React.FC = () => {
  const [rideStatus, setRideStatus] = useState<RideStatus>('idle');
  const [distance, setDistance] = useState(0); // in km
  const [elapsedTime, setElapsedTime] = useState(0); // in seconds
  const [fare, setFare] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const lastPositionRef = useRef<Position | null>(null);
  const stationaryTimeRef = useRef(0); // in seconds
  const rideStartTimeRef = useRef<number | null>(null);

  const calculateFare = useCallback(() => {
    const timeInMinutes = elapsedTime / 60;
    const stationaryTimeInMinutes = stationaryTimeRef.current / 60;

    let calculatedFare = FARE_CONFIG.BASE_FARE;
    calculatedFare += timeInMinutes * FARE_CONFIG.TIME_FARE_PER_MINUTE;
    calculatedFare += distance * FARE_CONFIG.DISTANCE_FARE_PER_KM;
    calculatedFare += FARE_CONFIG.PLATFORM_FEE;

    // Apply surcharges
    const now = new Date();
    const currentHour = now.getHours();
    if (currentHour >= FARE_CONFIG.NIGHT_SURCHARGE_START_HOUR || currentHour < FARE_CONFIG.NIGHT_SURCHARGE_END_HOUR) {
      calculatedFare *= (1 + FARE_CONFIG.NIGHT_SURCHARGE_RATE);
    }

    if (stationaryTimeInMinutes > FARE_CONFIG.WAIT_TIME_THRESHOLD_MINUTES) {
      calculatedFare *= (1 + FARE_CONFIG.WAIT_TIME_SURCHARGE_RATE);
    }
    
    // Enforce minimum fare
    if (calculatedFare < FARE_CONFIG.MINIMUM_FARE) {
      calculatedFare = FARE_CONFIG.MINIMUM_FARE;
    }

    setFare(calculatedFare);
  }, [distance, elapsedTime]);
  
  const resetState = useCallback(() => {
    setRideStatus('idle');
    setDistance(0);
    setElapsedTime(0);
    setFare(null);
    setError(null);
    lastPositionRef.current = null;
    stationaryTimeRef.current = 0;
    rideStartTimeRef.current = null;
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const handleStart = () => {
    resetState();
    setError(null);
    if (!navigator.geolocation) {
      setError("Geolocation is not supported by your browser.");
      return;
    }
    setRideStatus('running');
  };
  
  const handleStop = () => {
    setRideStatus('stopped');
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    calculateFare();
  };

  const handleReset = () => {
    resetState();
  };

  useEffect(() => {
    if (rideStatus !== 'running') {
      return;
    }
    
    rideStartTimeRef.current = Date.now();

    const timerId = setInterval(() => {
        if (rideStartTimeRef.current) {
            setElapsedTime(Math.floor((Date.now() - rideStartTimeRef.current) / 1000));
        }
    }, 1000);

    const successCallback: PositionCallback = (position) => {
      const { latitude, longitude, accuracy } = position.coords;
      const currentTimestamp = position.timestamp;

      if (accuracy > 50) { 
          return;
      }
      
      const currentPosition: Position = { lat: latitude, lng: longitude, timestamp: currentTimestamp };
      
      if (lastPositionRef.current) {
        const distanceIncrement = haversineDistance(lastPositionRef.current, currentPosition);
        const timeDiff = (currentPosition.timestamp - lastPositionRef.current.timestamp) / 1000; // in seconds
        
        if (timeDiff > 0) {
            const speedKph = (distanceIncrement / timeDiff) * 3600;

            if (speedKph < FARE_CONFIG.STATIONARY_SPEED_THRESHOLD_KPH) {
                stationaryTimeRef.current += timeDiff;
            } else {
                setDistance(prevDistance => prevDistance + distanceIncrement);
            }
        }
      }
      lastPositionRef.current = currentPosition;
    };

    const errorCallback: PositionErrorCallback = (error) => {
      setError(`Location error: ${error.message}`);
      setRideStatus('idle');
    };

    const options: PositionOptions = {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0,
    };
    
    watchIdRef.current = navigator.geolocation.watchPosition(successCallback, errorCallback, options);

    return () => {
      clearInterval(timerId);
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rideStatus]);


  return (
    <div className="bg-gray-900 text-white min-h-screen flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-gray-800 rounded-2xl shadow-2xl p-6 border border-gray-700 flex flex-col">
        <header className="text-center mb-6">
          <h1 className="text-3xl font-bold text-cyan-400 tracking-wider font-orbitron">Repido Meter</h1>
        </header>

        <main className="flex-grow">
          <MeterDisplay 
            distance={distance}
            timeInSeconds={elapsedTime}
            fare={fare}
            status={rideStatus}
          />

          {error && (
            <div className="bg-red-900/50 border border-red-700 text-red-300 px-4 py-3 rounded-lg relative my-4 text-sm flex items-center">
              <ExclamationTriangleIcon className="h-5 w-5 mr-3"/>
              <span>{error}</span>
            </div>
          )}

        </main>

        <footer className="mt-6">
          <div className="grid grid-cols-3 gap-4">
            <ControlButton onClick={handleStart} disabled={rideStatus === 'running'} variant="start">
              <PowerIcon className="h-6 w-6 mr-2" />
              Start
            </ControlButton>
            <ControlButton onClick={handleStop} disabled={rideStatus !== 'running'} variant="stop">
              <StopIcon className="h-6 w-6 mr-2" />
              Stop
            </ControlButton>
            <ControlButton onClick={handleReset} disabled={rideStatus === 'running'} variant="reset">
              <ArrowPathIcon className="h-6 w-6 mr-2" />
              Reset
            </ControlButton>
          </div>
          <p className="text-center text-xs text-gray-500 mt-6">created by Yash K Pathak</p>
        </footer>
      </div>
    </div>
  );
};

export default App;
