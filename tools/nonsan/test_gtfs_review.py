"""Synthetic GTFS runs on real stop identities. No production timetable in these tests."""
from io import BytesIO
from zipfile import ZipFile
import unittest
import subprocess
import json
from gtfs_review import ROOT, convert, inventory, seconds


class ReviewTest(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads((ROOT/'catalog.json').read_text())
        self.rid = 'TSB290000151'
        self.ids = [self.catalog['routes'][self.rid]['stops'][i] for i in (1,26)]
        self.review = dict(useAllowed=True, officialScheduledTimes=True, calendarReviewed=True,
                           crosswalkReviewed=True, source='synthetic',
                           stopIds=dict(zip('ab',self.ids)),
                           trips={'trip':dict(pattern=self.rid+'/0',route_id='r',orders=[1,26])})
        stops = ['stop_id,stop_name,stop_lon,stop_lat']
        for code, sid in self.review['stopIds'].items():
            stops.append(code+','+','.join(map(str,self.catalog['stops'][sid])))
        self.files = {
            'agency':'agency_name,agency_timezone\nfixture,Asia/Seoul',
            'routes':'route_id,route_short_name,route_type\nr,419,3',
            'trips':'route_id,service_id,trip_id\nr,s,trip',
            'calendar':('service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n'
                        's,1,1,1,1,1,1,0,20261201,20261231'),
            'calendar_dates':'service_id,date,exception_type\ns,20261212,2\ns,20261213,1',
            'stops':'\n'.join(stops),
            'stop_times':('trip_id,stop_id,stop_sequence,arrival_time,departure_time,timepoint\n'
                          'trip,a,1,08:20:00,08:20:30,1\ntrip,b,2,09:00:00,09:00:00,1')
        }

    def archive(self):
        b = BytesIO()
        with ZipFile(b,'w') as z:
            for k,v in self.files.items():
                z.writestr('test/'+k+'.txt',v)
        b.seek(0)
        return ZipFile(b)

    def run_import(self,day='2026-12-12',held=()):
        with self.archive() as z:
            return convert(z,self.catalog,self.review,day,held)

    def test_real_csa_calendar_round_trip(self):
        with self.archive() as z:
            self.assertEqual(inventory(z,self.catalog)['candidateTrips'],1)
        bundle = self.run_import()
        script = """
import {readFileSync} from 'node:fs';
import {createNonsanPlanner} from './routes/nonsan-transit.js';
const b=JSON.parse(readFileSync(0)), [origin,destination]=b.trips[0].calls;
const plan=createNonsanPlanner(JSON.parse(readFileSync('routes/data/nonsan/catalog.json')),b);
const r=await plan({origin,destination,region:'nonsan',mode:'transit',offline:true,
  departureTime:'2026-12-12T08:00:00+09:00'});
console.log(JSON.stringify([r.arrivalAt,r.movementS,r.durationS]));
"""
        result = subprocess.run(['node','--input-type=module','-e',script],cwd=ROOT.parents[2],
                                input=json.dumps(bundle),text=True,capture_output=True,check=True)
        self.assertEqual(json.loads(result.stdout),['2026-12-13T00:00:00.000Z',2370,90000])

    def test_analysis_feed_and_missing_confirmation(self):
        self.files['agency']=self.files['agency'].replace('fixture','KTDB')
        with self.assertRaisesRegex(ValueError,'KTDB'):
            self.run_import()
        self.review['calendarReviewed']=False
        with self.assertRaisesRegex(ValueError,'evidence'):
            self.run_import()

    def test_expired_and_held(self):
        with self.assertRaises(ValueError):
            self.run_import('2027-01-01')
        with self.assertRaises(ValueError):
            self.run_import(held={self.rid})
        self.assertEqual(seconds('24:35:10'),88510)

    def test_invalid_calls_and_ambiguous_service(self):
        for key,old,new in [('stop_times','09:00:00,1','09:00:00,0'),
                            ('stop_times','trip,b,2','trip,b,1'),
                            ('calendar_dates','20261213','20261212'),
                            ('stops','127.','126.'),('routes','419','419-1')]:
            with self.subTest(key=key,old=old):
                original=self.files[key]
                self.files[key]=original.replace(old,new)
                with self.assertRaises(ValueError):
                    self.run_import()
                self.files[key]=original
